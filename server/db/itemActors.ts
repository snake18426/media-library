/**
 * 影片 ↔ 演员 关联表（item_actors）的维护与查询。
 *
 * 为什么要有这张表：items.actors 存的是「名字的 JSON 数组」，只适合当 NFO 契约的事实来源；
 * 按演员查作品、统计作品数都要全量扫 items 再逐个名字比别名，上千部片时很浪费。
 * 这里把关系落成 (item_id, actor_id)，查询走索引，演员改名/合并也只需要动 actor_id —— id 不变。
 *
 * 名字 → id 的解析规则（演员允许同名）：
 * 1) 先看有没有同名档案，同名时挑资料更全的一条，再次按 id 从小到大；
 * 2) 其次看谁把这个名字当别名；
 * 3) 都没有就当场建一条空档案（扫描会把新名字带进来，这里兜底）。
 */
import type { DatabaseSync } from 'node:sqlite'
import { traditionalToSimplified } from '../libs/chineseConvert.ts'

/** 匹配用的键：转简体 + 小写（森澤佳奈 / 森泽佳奈 视为同一个写法） */
export const actorNameKey = (name: string): string => traditionalToSimplified(String(name || '').trim()).toLowerCase()

interface ActorCandidate {
    id: number
    name: string
    aliases: string[]
    /** 资料充实度：同名时用它挑「更像本人」的那条 */
    richness: number
}

interface RawActorCandidate {
    id: number
    name: string
    aliases: string
    avatar: string | null
    birthday: string | null
    zodiac: string | null
    height: number | null
    cup: string | null
    bust: number | null
    bio: string | null
    feature: string | null
}

const parseAliases = (raw: string): string[] => {
    try {
        const parsed = JSON.parse(raw || '[]')
        return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : []
    } catch {
        return []
    }
}

/**
 * 建一个「名字 → actorId」的解析器。
 * 一次查询把演员表读进来，批量同步时不要每条都查库。
 */
export function buildActorResolver(db: DatabaseSync): (name: string, createIfMissing?: boolean) => number | null {
    const rows = db
        .prepare('SELECT id, name, aliases, avatar, birthday, zodiac, height, cup, bust, bio, feature FROM actors')
        .all() as unknown as RawActorCandidate[]

    const candidates = new Map<string, ActorCandidate[]>()
    const push = (key: string, actor: ActorCandidate): void => {
        if (!key) return
        const list = candidates.get(key) || []
        if (!list.some((item) => item.id === actor.id)) list.push(actor)
        candidates.set(key, list)
    }

    for (const row of rows) {
        const actor: ActorCandidate = {
            id: Number(row.id),
            name: row.name,
            aliases: parseAliases(row.aliases),
            richness:
                [row.avatar, row.birthday, row.zodiac, row.height, row.cup, row.bust, row.bio].filter(Boolean).length +
                parseAliases(row.feature || '[]').length +
                parseAliases(row.aliases).length
        }
        push(actorNameKey(row.name), actor)
        for (const alias of actor.aliases) push(actorNameKey(alias), actor)
    }

    // 同名时：资料更全的优先，一样全就取 id 小的（入库更早）
    for (const list of candidates.values()) list.sort((a, b) => b.richness - a.richness || a.id - b.id)

    const insert = db.prepare('INSERT INTO actors (name, aliases, updated_at) VALUES (?, ?, ?)')

    return (name: string, createIfMissing = true): number | null => {
        const key = actorNameKey(name)
        if (!key) return null
        const hit = candidates.get(key)?.[0]
        if (hit) return hit.id
        if (!createIfMissing) return null
        const result = insert.run(String(name).trim(), '[]', Date.now())
        const id = Number(result.lastInsertRowid)
        const created: ActorCandidate = { id, name: String(name).trim(), aliases: [], richness: 0 }
        candidates.set(key, [created])
        return id
    }
}

/**
 * 同步一批影片的演员关联：先删该影片的旧行，再按 items.actors 重建。
 * 只删 item_id 维度的「该片」行，不影响别的影片。
 */
export function syncItemActors(
    db: DatabaseSync,
    items: { id: string; actors?: string[] }[],
    resolver?: (name: string, createIfMissing?: boolean) => number | null
): void {
    const rows = items.filter((item) => item?.id)
    if (!rows.length) return

    // 批量调用（如全量回填）时复用同一个解析器，别每条都重建一遍名字索引
    const resolve = resolver || buildActorResolver(db)
    const remove = db.prepare('DELETE FROM item_actors WHERE item_id = ?')
    // credit_name：这部片对她的署名写法（可能就是别名），显示与写回 NFO 都用它
    // ord：保持影片里演员的先后顺序（NFO / Jellyfin 的演员列表按这个排）
    const insert = db.prepare('INSERT OR IGNORE INTO item_actors (item_id, actor_id, credit_name, ord) VALUES (?, ?, ?, ?)')

    for (const item of rows) {
        remove.run(item.id)
        const seen = new Set<number>()
        let ord = 0
        for (const raw of item.actors || []) {
            const creditName = String(raw).trim()
            const actorId = resolve(creditName)
            if (!actorId || seen.has(actorId)) continue
            seen.add(actorId)
            insert.run(item.id, actorId, creditName, ord)
            ord += 1
        }
    }
}

/** items.actors 的 JSON 解析：坏数据当空数组，别让一行坏数据毁掉回填 */
const parseNames = (raw: string | null): string[] => {
    try {
        const parsed = JSON.parse(raw || '[]')
        return Array.isArray(parsed) ? parsed.map(String).map((value) => value.trim()).filter(Boolean) : []
    } catch {
        return []
    }
}

/**
 * 从 items.actors（老列）回填关联表：只在迁移时有效。
 *
 * 注意：v19 起 items.actors 不再写入，这一列只是历史遗留。
 * 所以「一个名字都没读到」时直接返回，绝不能把现存的关联表清空。
 */
export function backfillItemActors(db: DatabaseSync): number {
    let rows: { id: string; actors: string }[]
    try {
        rows = db.prepare('SELECT id, actors FROM items').all() as unknown as { id: string; actors: string }[]
    } catch {
        // v20 已经把 items.actors 删了，回填自然没有来源
        return 0
    }
    const hasLegacy = rows.some((row) => parseNames(row.actors).length > 0)
    if (!hasLegacy) return 0
    db.exec('DELETE FROM item_actors')
    const resolve = buildActorResolver(db)
    let linked = 0
    for (const row of rows) {
        const names = parseNames(row.actors)
        if (!names.length) continue
        syncItemActors(db, [{ id: row.id, actors: names }], resolve)
        linked += 1
    }
    return linked
}

/**
 * 全量取出「影片 → 署名列表」，供加载影片时注入内存。
 * 一条查询搞定，避免每部片单独查一次。
 */
export function loadAllItemCredits(db: DatabaseSync): Map<string, string[]> {
    const rows = db.prepare('SELECT item_id FROM item_actors').all() as unknown as { item_id: string }[]
    return loadCreditsForItemIds(db, rows.map((row) => row.item_id))
}

/** 只取给定影片 id 的「署名列表」，供分页列表注入，避免全量加载演员表 */
export function loadCreditsForItemIds(db: DatabaseSync, itemIds: string[]): Map<string, string[]> {
    const ids = itemIds.filter(Boolean)
    if (!ids.length) return new Map()
    const placeholders = ids.map(() => '?').join(',')
    const rows = db
        .prepare(`SELECT item_id, credit_name FROM item_actors WHERE item_id IN (${placeholders}) ORDER BY item_id, ord`)
        .all(...ids) as unknown as { item_id: string; credit_name: string | null }[]
    const map = new Map<string, string[]>()
    for (const row of rows) {
        const name = String(row.credit_name || '').trim()
        if (!name) continue
        const list = map.get(row.item_id) || []
        list.push(name)
        map.set(row.item_id, list)
    }
    return map
}

/** 单部影片的演员（带署名与主名），详情页胶囊直接用 */
export function loadItemActors(db: DatabaseSync, itemId: string): { actorId: number; creditName: string; name: string; avatar: string | null; favorite: boolean }[] {
    if (!itemId) return []
    const rows = db
        .prepare(
            `SELECT ia.actor_id AS actor_id, ia.credit_name AS credit_name, a.name AS name, a.avatar AS avatar, a.favorite AS favorite
             FROM item_actors ia JOIN actors a ON a.id = ia.actor_id
             WHERE ia.item_id = ?
             ORDER BY ia.ord, ia.credit_name`
        )
        .all(itemId) as unknown as { actor_id: number; credit_name: string | null; name: string; avatar: string | null; favorite: number }[]
    return rows.map((row) => ({
        actorId: Number(row.actor_id),
        creditName: row.credit_name || row.name,
        name: row.name,
        avatar: row.avatar,
        favorite: Boolean(row.favorite)
    }))
}

/** 某个名字（主名或别名，转简体小写后比）对应的演员 id；同名可能多个 */
export function resolveActorIdsByName(db: DatabaseSync, name: string): number[] {
    const key = actorNameKey(name)
    if (!key) return []
    const rows = db.prepare('SELECT id, name, aliases FROM actors').all() as unknown as { id: number; name: string; aliases: string }[]
    const ids: number[] = []
    for (const row of rows) {
        const aliases = parseAliases(row.aliases)
        if (actorNameKey(row.name) === key || aliases.some((alias) => actorNameKey(alias) === key)) ids.push(Number(row.id))
    }
    return ids
}

/** 这些演员关联的影片 id（按演员搜索用） */
export function loadItemIdsForActors(db: DatabaseSync, actorIds: number[]): string[] {
    if (!actorIds.length) return []
    const placeholders = actorIds.map(() => '?').join(',')
    const rows = db.prepare(`SELECT DISTINCT item_id FROM item_actors WHERE actor_id IN (${placeholders})`).all(...actorIds) as unknown as { item_id: string }[]
    return rows.map((row) => row.item_id)
}

/** 某位演员关联的影片 id（演员页的作品列表） */
export function loadActorItemIds(db: DatabaseSync, actorId: number): string[] {
    if (!actorId) return []
    const rows = db.prepare('SELECT item_id FROM item_actors WHERE actor_id = ?').all(actorId) as unknown as { item_id: string }[]
    return rows.map((row) => row.item_id)
}

/** 每位演员的作品数与最近入库时间（演员列表统计用，一次查完） */
export function loadActorWorkCounts(db: DatabaseSync): Map<number, { count: number; latest: number }> {
    const rows = db
        .prepare(
            `SELECT ia.actor_id AS actor_id,
                    COUNT(DISTINCT ia.item_id) AS count,
                    MAX(i.added_at) AS latest
             FROM item_actors ia
             LEFT JOIN items i ON i.id = ia.item_id
            
             GROUP BY ia.actor_id`
        )
        .all() as unknown as { actor_id: number; count: number; latest: number | null }[]
    return new Map(rows.map((row) => [Number(row.actor_id), { count: Number(row.count) || 0, latest: Number(row.latest) || 0 }]))
}

/** 合并演员时把关联行挪到目标名下（重复的自动去重） */
export function moveActorLinks(db: DatabaseSync, fromActorId: number, toActorId: number): void {
    if (!fromActorId || !toActorId || fromActorId === toActorId) return
    db.prepare('INSERT OR IGNORE INTO item_actors (item_id, actor_id, credit_name, ord) SELECT item_id, ?, credit_name, ord FROM item_actors WHERE actor_id = ?').run(toActorId, fromActorId)
    db.prepare('DELETE FROM item_actors WHERE actor_id = ?').run(fromActorId)
}

/** 删演员时清掉它的关联行 */
export function clearActorLinks(db: DatabaseSync, actorId: number): void {
    if (!actorId) return
    db.prepare('DELETE FROM item_actors WHERE actor_id = ?').run(actorId)
}
