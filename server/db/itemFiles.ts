/**
 * 媒体文件子表：一部影片的分集文件 + 每个文件的探测结果（容器 / 编码 / 分辨率 / 音轨）。
 *
 * 为什么单独一张表：同一部片可能有 cd1..cd5，各集的容器与编码都可能不同，
 * items.width 只能存一个数，播放器又需要「当前这一集」的真实编码，
 * 所以按 (item_id, part_index) 存明细。播放与详情页直接读这里，不再现场跑 ffprobe。
 */
import { getDb, withTransaction } from './index.ts'
import { toRuntimePath, toStoredPath } from './pathStore.ts'
import type { TrackInfo } from '../libs/ffmpeg.ts'

/** 播放与详情页共用的一条文件记录 */
export interface MediaFile {
    partIndex: number
    /** 展示名：全片 / 第 1 集 */
    label: string
    path: string
    size: number
    mtime: number
    duration: number
    width: number
    height: number
    bitrate: number
    /** 容器扩展名，小写带点（.mp4 / .mkv） */
    container: string
    videoCodec: string
    audioCodec: string
    hasAudio: boolean
    /** 全部音轨（含语言、声道），播放器的音轨菜单也用它 */
    audioTracks: TrackInfo[]
    /** 内嵌字幕轨（图片字幕也留着，播放器菜单会自行过滤） */
    subtitleTracks: TrackInfo[]
    probedAt: number
}

interface MediaFileRow {
    item_id: string
    part_index: number
    label: string
    path: string
    library_folder?: string
    size: number
    mtime: number
    duration: number
    width: number
    height: number
    bitrate: number
    container: string
    video_codec: string
    audio_codec: string
    has_audio: number
    audio_tracks: string
    subtitle_tracks: string
    probed_at: number
}

const parseTracks = (value: string): TrackInfo[] => {
    try {
        const parsed = JSON.parse(value)
        return Array.isArray(parsed) ? (parsed as TrackInfo[]) : []
    } catch {
        return []
    }
}

const rowToFile = (row: MediaFileRow, libraryFolder = ''): MediaFile => ({
    partIndex: Number(row.part_index) || 0,
    label: row.label || '',
    path: toRuntimePath(row.path, row.library_folder ?? libraryFolder),
    size: Number(row.size) || 0,
    mtime: Number(row.mtime) || 0,
    duration: Number(row.duration) || 0,
    width: Number(row.width) || 0,
    height: Number(row.height) || 0,
    bitrate: Number(row.bitrate) || 0,
    container: row.container || '',
    videoCodec: row.video_codec || '',
    audioCodec: row.audio_codec || '',
    hasAudio: Boolean(row.has_audio),
    audioTracks: parseTracks(row.audio_tracks),
    subtitleTracks: parseTracks(row.subtitle_tracks || '[]'),
    probedAt: Number(row.probed_at) || 0
})

/**
 * 整体替换某个条目的文件列表。
 * 分集数量会变（比如补了 cd2），所以先清后插，避免留下已经不存在的旧集。
 */
export function replaceItemFiles(itemId: string, files: MediaFile[]): void {
    if (!itemId) return
    const db = getDb()
    const owner = db
        .prepare('SELECT l.folder AS folder FROM items i JOIN libraries l ON l.id = i.library_id WHERE i.id = ?')
        .get(itemId) as { folder: string } | undefined
    if (!owner) throw new Error(`条目不存在或未归属媒体库：${itemId}`)
    withTransaction(db, () => {
        db.prepare('DELETE FROM item_files WHERE item_id = ?').run(itemId)
        const insert = db.prepare(`INSERT INTO item_files (
            item_id, part_index, path, size, mtime, label, duration, width, height, bitrate,
            container, video_codec, audio_codec, has_audio, audio_tracks, subtitle_tracks, probed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        for (const file of files) {
            insert.run(
                itemId,
                file.partIndex,
                toStoredPath(file.path, owner.folder),
                file.size,
                file.mtime,
                file.label,
                file.duration,
                file.width,
                file.height,
                file.bitrate,
                file.container,
                file.videoCodec,
                file.audioCodec,
                file.hasAudio ? 1 : 0,
                JSON.stringify(file.audioTracks || []),
                JSON.stringify(file.subtitleTracks || []),
                file.probedAt
            )
        }
    })
}

/** 读一个条目的全部文件，按分集序号排序 */
export function loadItemFiles(itemId: string): MediaFile[] {
    if (!itemId) return []
    const rows = getDb()
        .prepare(
            `SELECT f.*, l.folder AS library_folder
             FROM item_files f
             JOIN items i ON i.id = f.item_id
             JOIN libraries l ON l.id = i.library_id
             WHERE f.item_id = ?
             ORDER BY f.part_index`
        )
        .all(itemId) as unknown as MediaFileRow[]
    return rows.map((row) => rowToFile(row))
}

/** 批量读：列表页一次查多部影片时用，避免 N+1 */
export function loadItemFilesFor(itemIds: string[]): Map<string, MediaFile[]> {
    const result = new Map<string, MediaFile[]>()
    if (!itemIds.length) return result
    const placeholders = itemIds.map(() => '?').join(', ')
    const rows = getDb()
        .prepare(
            `SELECT f.*, l.folder AS library_folder
             FROM item_files f
             JOIN items i ON i.id = f.item_id
             JOIN libraries l ON l.id = i.library_id
             WHERE f.item_id IN (${placeholders})
             ORDER BY f.part_index`
        )
        .all(...itemIds) as unknown as MediaFileRow[]
    for (const row of rows) {
        const list = result.get(row.item_id) || []
        list.push(rowToFile(row))
        result.set(row.item_id, list)
    }
    return result
}

/** 记录探测签名：与 items.fingerprint 对比，决定要不要重跑 ffprobe */
export function setFilesSignature(itemId: string, signature: string): void {
    getDb().prepare('UPDATE items SET files_signature = ? WHERE id = ?').run(signature, itemId)
}

/**
 * 待探测的条目：
 * 1) 新入库（签名为空）或文件已变化（签名与指纹不一致）；
 * 2) 从没写过探测记录的老条目（升级前只存过 items.width）。
 * 探测过但读不出编码的文件会有 probed_at，不会反复重试，避免坏文件把队列卡死。
 */
export function listItemsNeedingFiles(limit: number): { id: string }[] {
    const rows = getDb()
        .prepare(
            `SELECT id FROM items
             WHERE files_signature = '' OR files_signature <> fingerprint
                OR NOT EXISTS (SELECT 1 FROM item_files f WHERE f.item_id = items.id AND f.probed_at > 0)
             GROUP BY id
             LIMIT ?`
        )
        .all(limit) as unknown as { id: string }[]
    return rows.map((row) => ({ id: row.id }))
}

export function countItemsNeedingFiles(): number {
    const row = getDb()
        .prepare(
            `SELECT COUNT(*) AS c FROM (
                SELECT id FROM items
                WHERE files_signature = '' OR files_signature <> fingerprint
                   OR NOT EXISTS (SELECT 1 FROM item_files f WHERE f.item_id = items.id AND f.probed_at > 0)
                GROUP BY id
             )`
        )
        .get() as { c: number }
    return Number(row?.c) || 0
}

/** 清掉某个条目的文件记录（重新探测前、或文件全部消失时） */
export function clearItemFiles(itemId: string): void {
    getDb().prepare('DELETE FROM item_files WHERE item_id = ?').run(itemId)
}
