/** 片单：自定义分组（收藏之外的第二层组织）。 */
import { getDb } from './index.ts'

export interface CollectionRow {
    id: number
    name: string
    created_at: number
}

export interface CollectionSummary {
    id: number
    name: string
    count: number
    createdAt: number
}

/** 没建过任何片单时的兜底分组，收藏时自动放进来 */
export const DEFAULT_COLLECTION_NAME = '默认收藏夹'

export function ensureDefaultCollection(): number {
    const db = getDb()
    const hit = db.prepare('SELECT id FROM collections WHERE name = ?').get(DEFAULT_COLLECTION_NAME) as { id: number } | undefined
    if (hit) return Number(hit.id)
    const created = createCollection(DEFAULT_COLLECTION_NAME)
    return created?.id || 0
}

export function listCollections(): CollectionSummary[] {
    const rows = getDb()
        .prepare(
            `SELECT c.id, c.name, c.created_at, COUNT(ci.item_id) AS count
             FROM collections c
             LEFT JOIN collection_items ci ON ci.collection_id = c.id
             GROUP BY c.id
             ORDER BY c.created_at ASC`
        )
        .all() as unknown as (CollectionRow & { count: number })[]
    return rows.map((row) => ({ id: row.id, name: row.name, count: Number(row.count) || 0, createdAt: row.created_at }))
}

export function createCollection(name: string): CollectionSummary | null {
    const trimmed = name.trim().slice(0, 40)
    if (!trimmed) return null
    const db = getDb()
    const exists = db.prepare('SELECT id FROM collections WHERE name = ?').get(trimmed) as { id: number } | undefined
    if (exists) return listCollections().find((item) => item.id === exists.id) || null
    const now = Date.now()
    const result = db.prepare('INSERT INTO collections (name, created_at) VALUES (?, ?)').run(trimmed, now)
    return { id: Number(result.lastInsertRowid), name: trimmed, count: 0, createdAt: now }
}

export function renameCollection(id: number, name: string): boolean {
    const trimmed = name.trim().slice(0, 40)
    if (!trimmed) return false
    const result = getDb().prepare('UPDATE collections SET name = ? WHERE id = ?').run(trimmed, id)
    return Number(result.changes) > 0
}

export function deleteCollection(id: number): void {
    const db = getDb()
    db.prepare('DELETE FROM collection_items WHERE collection_id = ?').run(id)
    db.prepare('DELETE FROM collections WHERE id = ?').run(id)
}

/** 加入 / 移出片单；itemId 统一用 md5 id 存，uid 变化不影响归属 */
export function setCollectionItem(collectionId: number, itemId: string, added: boolean): void {
    const db = getDb()
    if (added) {
        db.prepare('INSERT INTO collection_items (collection_id, item_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(collectionId, itemId, Date.now())
    } else {
        db.prepare('DELETE FROM collection_items WHERE collection_id = ? AND item_id = ?').run(collectionId, itemId)
    }
}

export function listCollectionItemIds(collectionId: number): string[] {
    const rows = getDb()
        .prepare('SELECT item_id FROM collection_items WHERE collection_id = ? ORDER BY created_at DESC')
        .all(collectionId) as unknown as { item_id: string }[]
    return rows.map((row) => row.item_id)
}

/** 某部影片所属的片单 id（详情页高亮已加入的片单） */
export function listCollectionIdsOfItem(itemId: string): number[] {
    const rows = getDb().prepare('SELECT collection_id FROM collection_items WHERE item_id = ?').all(itemId) as unknown as { collection_id: number }[]
    return rows.map((row) => Number(row.collection_id))
}
