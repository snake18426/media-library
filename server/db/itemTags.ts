/**
 * 影片 ↔ 标签 关联表（item_tags）与标签字典（tags）。
 *
 * 标签原本只存在 items.genres 的 JSON 里：要列出「所有标签」得全表扫，
 * 想按标签筛片也只能字符串包含匹配（「剧情」会误中「剧情片」）。
 * 这里把它落成关系数据：标签字典带冗余计数供标签页直接用，筛选走 item_tags 索引。
 *
 * items.genres 保留 —— 它是扫描 / 刮削 / NFO <genre> 的原始字段，写入时同步到这两张表。
 */
import type { DatabaseSync } from 'node:sqlite'
import { traditionalToSimplified } from '../libs/chineseConvert.ts'

/**
 * 标签键：转简体 + 小写。
 * 同一类别在不同源里会写成「东京热 / 東京熱」，按原串会分裂成两个标签，转简体后能合到一起。
 */
const tagKey = (name: string): string => traditionalToSimplified(String(name || '').trim()).toLowerCase()

/**
 * NFO 里的结构化字段被当成 genre 写回去又读回来（系列:xxx / 导演:xxx / 制作商:xxx）。
 * 这些是元数据不是标签，详情页已经有独立位置，标签页里出现只会把列表淹掉，所以在这里挡掉。
 */
const SYNTHETIC_TAG = /^(系列|导演|導演|发行商|發行商|制作商|製作商)\s*[:：]/

export const isTagName = (name: string): boolean => {
    const value = String(name || '').trim()
    return Boolean(value) && !SYNTHETIC_TAG.test(value)
}

/** 名字 → 标签 id 的解析器；批量同步时复用，避免每条都重建字典 */
export function buildTagResolver(db: DatabaseSync): (name: string) => number | null {
    const rows = db.prepare('SELECT id, name, kind FROM tags').all() as unknown as { id: number; name: string; kind: string }[]
    const index = new Map<string, number>()
    for (const row of rows) index.set(`${row.kind}:${tagKey(row.name)}`, Number(row.id))

    const insert = db.prepare('INSERT INTO tags (name, kind, item_count, updated_at) VALUES (?, ?, 0, ?)')

    return (name: string): number | null => {
        if (!isTagName(name)) return null
        const key = tagKey(name)
        if (!key) return null
        const mapKey = `genre:${key}`
        const hit = index.get(mapKey)
        if (hit) return hit
        const result = insert.run(String(name).trim(), 'genre', Date.now())
        const id = Number(result.lastInsertRowid)
        index.set(mapKey, id)
        return id
    }
}

/**
 * 重算这些标签的影片数（关联变化后调用，只算受影响的）。
 * 只数已入库的影片（censored / uncensored）：待整理目录里的条目在影片列表里看不到，
 * 算进标签数会出现「写着 415 部，点进去只有 408」。
 */
export const refreshTagCounts = (db: DatabaseSync, tagIds: Iterable<number>): void => {
    const update = db.prepare(
        `UPDATE tags SET item_count = (
            SELECT COUNT(*) FROM item_tags it
            JOIN items i ON i.id = it.item_id
            WHERE it.tag_id = tags.id
         ), updated_at = ? WHERE id = ?`
    )
    const now = Date.now()
    for (const id of new Set(tagIds)) update.run(now, id)
}

/**
 * 同步一批影片的标签关联：先删该片的旧行，再按 items.genres 重建。
 * 只动这些影片自己的行，不影响别的片。
 */
export function syncItemTags(
    db: DatabaseSync,
    items: { id: string; genres?: string[] }[],
    resolver?: (name: string) => number | null
): void {
    const rows = items.filter((item) => item?.id)
    if (!rows.length) return

    const resolve = resolver || buildTagResolver(db)
    const remove = db.prepare('DELETE FROM item_tags WHERE item_id = ?')
    const insert = db.prepare('INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?, ?)')
    const readOld = db.prepare('SELECT tag_id FROM item_tags WHERE item_id = ?')

    for (const item of rows) {
        const touched = new Set<number>()
        for (const row of readOld.all(item.id) as unknown as { tag_id: number }[]) touched.add(Number(row.tag_id))
        remove.run(item.id)
        for (const raw of item.genres || []) {
            const tagId = resolve(String(raw))
            if (!tagId) continue
            insert.run(item.id, tagId)
            touched.add(tagId)
        }
        refreshTagCounts(db, touched)
    }
}

/** 全量回填：迁移时跑一次，也可当作「重建标签索引」 */
export function backfillItemTags(db: DatabaseSync): number {
    const rows = db.prepare('SELECT id, genres FROM items').all() as unknown as { id: string; genres: string }[]
    db.exec('DELETE FROM item_tags')
    const resolve = buildTagResolver(db)
    let linked = 0
    for (const row of rows) {
        const names = ((): string[] => {
            try {
                const parsed = JSON.parse(row.genres || '[]')
                return Array.isArray(parsed) ? parsed.map(String).map((value) => value.trim()).filter(Boolean) : []
            } catch {
                return []
            }
        })()
        if (!names.length) continue
        syncItemTags(db, [{ id: row.id, genres: names }], resolve)
        linked += 1
    }
    // 兜底：所有标签的计数按关联表重算一遍
    refreshTagCounts(db, (db.prepare('SELECT id FROM tags').all() as unknown as { id: number }[]).map((row) => Number(row.id)))
    return linked
}

/** 标签页用的字典：只返回有影片的标签 */
export function loadTagList(db: DatabaseSync): { id: number; name: string; count: number }[] {
    const rows = db
        .prepare("SELECT id, name, item_count FROM tags WHERE item_count > 0 ORDER BY item_count DESC, name ASC")
        .all() as unknown as { id: number; name: string; item_count: number }[]
    return rows.map((row) => ({ id: Number(row.id), name: row.name, count: Number(row.item_count) }))
}

/** 某标签下的影片 id（列表接口筛选用） */
export function loadItemIdsForTag(db: DatabaseSync, tagId: number): string[] {
    if (!tagId) return []
    const rows = db.prepare('SELECT item_id FROM item_tags WHERE tag_id = ?').all(tagId) as unknown as { item_id: string }[]
    return rows.map((row) => row.item_id)
}

/** 某部影片的标签名（详情页/编辑回显用） */
export function loadItemTags(db: DatabaseSync, itemId: string): { id: number; name: string }[] {
    if (!itemId) return []
    const rows = db
        .prepare('SELECT t.id AS id, t.name AS name FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id = ? ORDER BY t.name')
        .all(itemId) as unknown as { id: number; name: string }[]
    return rows.map((row) => ({ id: Number(row.id), name: row.name }))
}
