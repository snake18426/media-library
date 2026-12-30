/** 播放进度：按「影片 + 分集」存服务端，配合本地缓存实现换设备续播。 */
import { getDb } from './index.ts'

/**
 * 播放进度一律按 uid 存。
 * 入参可能是 uid（纯数字）或旧的 md5，这里统一转一次；转不到就原样用。
 */
const resolvePlayKey = (itemId: string): string => {
    if (!itemId || /^\d+$/.test(itemId)) return itemId
    const row = getDb().prepare('SELECT uid FROM items WHERE id = ?').get(itemId) as { uid: number } | undefined
    return row?.uid ? String(row.uid) : itemId
}

export interface PlayState {
    itemId: string
    partIndex: number
    /** 已播秒数 */
    position: number
    /** 总时长（秒），用于判断是否看完 */
    duration: number
    /** 是否已看完（播到结尾） */
    played: boolean
    updatedAt: number
}

interface PlayStateRow {
    item_id: string
    part_index: number
    position: number
    duration: number
    played: number
    updated_at: number
}

const rowToState = (row: PlayStateRow): PlayState => ({
    itemId: row.item_id,
    partIndex: row.part_index,
    position: row.position,
    duration: row.duration,
    played: Boolean(row.played),
    updatedAt: row.updated_at
})

export function getPlayState(itemId: string, partIndex = 0): PlayState | null {
    const row = getDb()
        .prepare('SELECT * FROM play_state WHERE item_id = ? AND part_index = ?')
        .get(resolvePlayKey(itemId), partIndex) as unknown as PlayStateRow | undefined
    return row ? rowToState(row) : null
}

export function savePlayState(state: {
    itemId: string
    partIndex?: number
    position: number
    duration?: number
    played?: boolean
}): PlayState {
    const itemId = resolvePlayKey(state.itemId)
    const partIndex = Math.max(0, Math.trunc(state.partIndex || 0))
    const position = Math.max(0, Number(state.position) || 0)
    const duration = Math.max(0, Number(state.duration) || 0)
    const played = state.played ? 1 : 0
    const now = Date.now()
    getDb()
        .prepare(
            `INSERT INTO play_state (item_id, part_index, position, duration, played, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(item_id, part_index) DO UPDATE SET
                position = excluded.position, duration = excluded.duration,
                played = excluded.played, updated_at = excluded.updated_at`
        )
        .run(itemId, partIndex, position, duration, played, now)
    return { itemId, partIndex, position, duration, played: Boolean(played), updatedAt: now }
}

/** 某部影片所有分集的进度，用于详情页展示「看到哪」 */
export function listPlayStates(itemId: string): PlayState[] {
    const rows = getDb().prepare('SELECT * FROM play_state WHERE item_id = ? ORDER BY part_index').all(resolvePlayKey(itemId)) as unknown as PlayStateRow[]
    return rows.map(rowToState)
}

/** 删除某部影片的观看进度（所有分集） */
export function deletePlayState(itemId: string): number {
    return Number(getDb().prepare('DELETE FROM play_state WHERE item_id = ?').run(resolvePlayKey(itemId)).changes)
}

/** 清空全部观看进度 */
export function clearPlayStates(): number {
    return Number(getDb().prepare('DELETE FROM play_state').run().changes)
}
