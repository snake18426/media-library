/** 首页聚合：继续观看、最近添加与概览统计。 */
import { getDb, getLibraryFolderMap } from './index.ts'
import { countItems, rowToItem, type ItemRow } from './items.ts'
import { readSetting, writeSetting } from './settings.ts'

/** 继续观看的门槛：太靠前（刚点开）不算「在看」 */
const CONTINUE_MIN_SECONDS = 30

export interface ContinueEntry {
    movie: MovieListItem
    position: number
    duration: number
    partIndex: number
    updatedAt: number
}

interface ContinueRow {
    id: string
    progress_position: number
    progress_duration: number
    progress_part: number
    progress_updated: number
}

/**
 * 继续观看：每个影片取最新一次进度，未看完且已播过 30 秒。
 * 同一部剧多集时只出现一次（取最近播放的那集）。
 */
export function listContinueWatching(limit = 12): ContinueEntry[] {
    const db = getDb()
    const folders = getLibraryFolderMap(db)
    const rows = db
        .prepare(
            `SELECT i.*, p.position AS progress_position, p.duration AS progress_duration,
                    p.part_index AS progress_part, p.updated_at AS progress_updated
             FROM items i
             JOIN (
                SELECT item_id, MAX(updated_at) AS latest
                FROM play_state
                WHERE played = 0 AND position >= ?
                GROUP BY item_id
             ) latest ON latest.item_id = i.id
             JOIN play_state p ON p.item_id = i.id AND p.updated_at = latest.latest
             ORDER BY p.updated_at DESC
             LIMIT ?`
        )
        .all(CONTINUE_MIN_SECONDS, limit) as unknown as ContinueRow[]

    return rows.map((row) => {
        const itemRow = row as unknown as ItemRow
        return {
            movie: rowToItem(itemRow, folders.get(Number(itemRow.library_id)) || ''),
            position: row.progress_position,
            duration: row.progress_duration,
            partIndex: row.progress_part,
            updatedAt: row.progress_updated
        }
    })
}

/** 最近添加：按入库时间倒序，用于首页「最近加入」 */
export function listRecentlyAdded(limit = 12): MovieListItem[] {
    const db = getDb()
    const folders = getLibraryFolderMap(db)
    const rows = db
        .prepare(
            `SELECT * FROM items
             ORDER BY added_at DESC
             LIMIT ?`
        )
        .all(limit) as unknown as ItemRow[]
    return rows.map((row) => rowToItem(row, folders.get(Number(row.library_id)) || ''))
}

/** 随机一部：首页「随机看看」入口。按 id 偏移抽样，避免 ORDER BY RANDOM() 全表排序 */
export function randomItem(): MovieListItem | null {
    const db = getDb()
    const total = Number((db.prepare('SELECT COUNT(*) AS c FROM items').get() as { c: number }).c)
    if (!total) return null
    const offset = Math.floor(Math.random() * total)
    const row = db.prepare('SELECT * FROM items ORDER BY id LIMIT 1 OFFSET ?').get(offset) as unknown as ItemRow | undefined
    return row ? rowToItem(row, getLibraryFolderMap(db).get(Number(row.library_id)) || '') : null
}

interface DailyPicksRecord {
    /** 本地日期 YYYY-MM-DD */
    date: string
    ids: string[]
}

const dayKey = (date: Date): string =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const previousDayKey = (date: Date): string => dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1))

/**
 * 每日推荐：同一天返回同一批（落库记住当天选了哪些），第二天整体换一批且不与昨天重复。
 * 按媒体库分组、跨库轮转偏移抽样：轮播条目来自不同的库，避免按 id 连续切片时
 * 整段落在同一个库的 id 区间里（items.id 是 TEXT 数字串，字典序 + 连续 OFFSET 会把
 * 同一库的相邻 id 取成一屏）。库内仍是偏移抽样，不走 ORDER BY RANDOM() 全表排序。
 */
export function dailyPicks(limit = 5, now: Date = new Date()): MovieListItem[] {
    const db = getDb()
    const today = dayKey(now)
    const record = readSetting<DailyPicksRecord | null>('homeDailyPicks', null)
    const folders = getLibraryFolderMap(db)
    const loadByIds = (ids: string[]): MovieListItem[] => {
        if (!ids.length) return []
        const rows = db
            .prepare(`SELECT * FROM items WHERE id IN (${ids.map(() => '?').join(',')})`)
            .all(...ids) as unknown as ItemRow[]
        const byId = new Map(rows.map((row) => [row.id, row]))
        return ids
            .map((id) => byId.get(id))
            .filter((row): row is ItemRow => Boolean(row))
            .map((row) => rowToItem(row, folders.get(Number(row.library_id)) || ''))
    }

    // 当天已经选过：原样返回，保证刷新 / 多人访问时轮播不跳变
    if (record && record.date === today && Array.isArray(record.ids)) {
        return loadByIds(record.ids).slice(0, limit)
    }

    // 昨天的推荐不能出现在今天的轮播里
    const excluded = record && record.date === previousDayKey(now) && Array.isArray(record.ids) ? [...new Set(record.ids.filter(Boolean))] : []
    const notInSql = excluded.length ? ` AND id NOT IN (${excluded.map(() => '?').join(',')})` : ''
    const eligibleSql = `library_id IS NOT NULL AND (has_fanart = 1 OR has_poster = 1)${notInSql}`

    const libs = db
        .prepare(`SELECT library_id AS libraryId, COUNT(*) AS c FROM items WHERE ${eligibleSql} GROUP BY library_id ORDER BY library_id`)
        .all(...excluded) as unknown as { libraryId: number; c: number }[]
    if (!libs.length) {
        writeSetting('homeDailyPicks', { date: today, ids: [] } satisfies DailyPicksRecord)
        return []
    }

    const seed = Number(today.replace(/-/g, ''))
    const libCount = libs.length
    // 起始库随日期种子错开，避免库数多于轮播条数时，永远只取排在最前的几个库
    const startIdx = seed % libCount
    const stmt = db.prepare(`SELECT * FROM items WHERE library_id = ? AND ${eligibleSql} ORDER BY id LIMIT 1 OFFSET ?`)

    const picked: MovieListItem[] = []
    const seen = new Set<string>()
    let round = 0
    let stagnantRounds = 0
    const maxRounds = Math.max(8, libCount + 2, Math.ceil(limit / Math.max(1, libCount)) + 2)
    while (picked.length < limit && round < maxRounds) {
        const before = picked.length
        for (let step = 0; step < libCount; step++) {
            if (picked.length >= limit) break
            const idx = (startIdx + step) % libCount
            const lib = libs[idx]
            if (!lib.c) continue
            const offset = (seed + round * libCount + step) % lib.c
            const row = stmt.get(lib.libraryId, ...excluded, offset) as unknown as ItemRow | undefined
            if (!row || seen.has(row.id)) continue
            seen.add(row.id)
            picked.push(rowToItem(row, folders.get(Number(row.library_id)) || ''))
        }
        stagnantRounds = picked.length === before ? stagnantRounds + 1 : 0
        if (stagnantRounds >= 2) break
        round++
    }

    const ids = picked.map((item) => item.id)
    writeSetting('homeDailyPicks', { date: today, ids } satisfies DailyPicksRecord)
    return picked
}

/** 某个媒体库的随机推荐（每次请求重新随机，用于首页分库列表）。偏移抽样，不走 RANDOM() 全表排序 */
export function libraryRandom(libraryId: number, limit = 10): MovieListItem[] {
    const db = getDb()
    const total = Number(
        (db.prepare('SELECT COUNT(*) AS c FROM items WHERE library_id = ?').get(libraryId) as { c: number }).c
    )
    if (!total) return []

    const folder = getLibraryFolderMap(db).get(libraryId) || ''
    const size = Math.min(limit, total)
    const offsets = new Set<number>()
    while (offsets.size < size) offsets.add(Math.floor(Math.random() * total))

    const rows: MovieListItem[] = []
    for (const offset of offsets) {
        const row = db
            .prepare('SELECT * FROM items WHERE library_id = ? ORDER BY id LIMIT 1 OFFSET ?')
            .get(libraryId, offset) as unknown as ItemRow | undefined
        if (row) rows.push(rowToItem(row, folder))
    }
    return rows
}

/** 首页概览：总片数、继续观看数 */
export function homeStats(): { total: number; continueCount: number } {
    const counts = countItems()
    const total = counts.total
    const row = getDb()
        .prepare('SELECT COUNT(DISTINCT item_id) AS c FROM play_state WHERE played = 0 AND position >= ?')
        .get(CONTINUE_MIN_SECONDS) as unknown as { c: number }
    return { total, continueCount: Number(row?.c) || 0 }
}
