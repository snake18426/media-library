/** 媒体库统计：格式、分辨率、体积、库分布与标签 Top。全部基于 items 表，不额外建缓存表。 */
import { getDb, getLibraryFolderMap } from './index.ts'
import { toRuntimePath } from './pathStore.ts'

export interface StatsBucket {
    label: string
    count: number
    size: number
}

export interface StatsSnapshot {
    /** 去重后的影片总数（同一部可能同时出现在两个桶里） */
    total: number
    /** 总占用字节 */
    totalSize: number
    /** 收藏数 */
    favoriteCount: number
    /** 有演员署名的影片数（演员 Top 的分母） */
    actorLinked: number
    /** 已探测分辨率的条数 */
    probed: number
    byFormat: StatsBucket[]
    byResolution: StatsBucket[]
    bySize: StatsBucket[]
    byLibrary: StatsBucket[]
    topGenres: { name: string; count: number }[]
    topActors: { name: string; count: number }[]
}

interface ItemStatRow {
    id: string
    size: number
    extension: string
    width: number
    height: number
    library_id: number | null
    favorite: number
    genres: string
}

const SIZE_LABELS: { label: string; min: number; max: number }[] = [
    { label: '小于 1 GB', min: 0, max: 1 },
    { label: '1 – 3 GB', min: 1, max: 3 },
    { label: '3 – 6 GB', min: 3, max: 6 },
    { label: '6 – 10 GB', min: 6, max: 10 },
    { label: '10 GB 以上', min: 10, max: Number.POSITIVE_INFINITY }
]

/** 分辨率按高度分档；同档内宽度差异（21:9 等）不单独拆 */
const resolutionLabel = (width: number, height: number): string => {
    if (!width || !height) return '未探测'
    if (height >= 2000 || width >= 3800) return '4K（2160p 及以上）'
    if (height >= 1400 || width >= 2500) return '2K（1440p）'
    if (height >= 1000 || width >= 1900) return '1080p'
    if (height >= 700) return '720p'
    return '720p 以下'
}

const parseTags = (raw: string, skipPrefixed: boolean): string[] => {
    try {
        const parsed = JSON.parse(raw || '[]')
        if (!Array.isArray(parsed)) return []
        const list = parsed.map(String).filter(Boolean)
        return skipPrefixed ? list.filter((tag) => !/[:：]/.test(tag)) : list
    } catch {
        return []
    }
}

const bump = (map: Map<string, StatsBucket>, label: string, size: number): void => {
    const hit = map.get(label)
    if (hit) {
        hit.count += 1
        hit.size += size
    } else {
        map.set(label, { label, count: 1, size })
    }
}

/** 生成一份统计快照；1.5k 行以内直接在内存里聚合，比在 SQL 里拼一堆 CASE 更可读 */
export function buildStats(): StatsSnapshot {
    const db = getDb()
    const rows = db
        .prepare(
            `SELECT id, MAX(file_size) AS size, MAX(extension) AS extension, MAX(width) AS width, MAX(height) AS height,
                    MAX(library_id) AS library_id, MAX(favorite) AS favorite, MAX(genres) AS genres
             FROM items
             GROUP BY id`
        )
        .all() as unknown as ItemStatRow[]

    const libraries = new Map<number, string>()
    for (const row of db.prepare('SELECT id, name FROM libraries').all() as unknown as { id: number; name: string }[]) {
        libraries.set(row.id, row.name)
    }

    const byFormat = new Map<string, StatsBucket>()
    const byResolution = new Map<string, StatsBucket>()
    const bySize = new Map<string, StatsBucket>()
    const byLibrary = new Map<string, StatsBucket>()
    const genreHits = new Map<string, number>()

    let totalSize = 0
    let favoriteCount = 0
    let probed = 0

    for (const row of rows) {
        const size = Number(row.size) || 0
        totalSize += size
        if (row.favorite) favoriteCount += 1
        if (row.width && row.height) probed += 1

        const ext = (row.extension || '').replace(/^\./, '').toUpperCase() || '未知'
        bump(byFormat, ext, size)
        bump(byResolution, resolutionLabel(Number(row.width) || 0, Number(row.height) || 0), size)

        const gb = size / 1024 / 1024 / 1024
        const bucket = SIZE_LABELS.find((item) => gb >= item.min && gb < item.max) || SIZE_LABELS[0]
        bump(bySize, bucket.label, size)

        bump(byLibrary, row.library_id ? libraries.get(Number(row.library_id)) || '未归属' : '未归属', size)

        for (const genre of parseTags(row.genres, true)) genreHits.set(genre, (genreHits.get(genre) || 0) + 1)
    }

    /*
     * 演员 Top 走关联表按 id 归并：同一人的别名、改名后的旧写法都不会各算一份。
     * 只统计已入库（censored / uncensored）的影片，和列表口径一致。
     */
    const actorHits = new Map<string, number>()
    const actorRows = db
        .prepare(
            `SELECT a.name AS name, COUNT(DISTINCT ia.item_id) AS count
             FROM item_actors ia
             JOIN actors a ON a.id = ia.actor_id
             JOIN items i ON i.id = ia.item_id
            
             GROUP BY ia.actor_id`
        )
        .all() as unknown as { name: string; count: number }[]
    for (const row of actorRows) actorHits.set(row.name, Number(row.count))
    const actorLinked = actorRows.length

    const sorted = (map: Map<string, StatsBucket>, bySizeFirst = false): StatsBucket[] =>
        [...map.values()].sort((a, b) => (bySizeFirst ? b.size - a.size : b.count - a.count))

    const top = (map: Map<string, number>, limit: number) =>
        [...map.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, limit)
            .map(([name, count]) => ({ name, count }))

    return {
        total: rows.length,
        totalSize,
        favoriteCount,
        actorLinked,
        probed,
        byFormat: sorted(byFormat),
        byResolution: sorted(byResolution),
        bySize: sorted(bySize, true),
        byLibrary: sorted(byLibrary),
        topGenres: top(genreHits, 12),
        topActors: top(actorHits, 12)
    }
}

/** 还有多少条没探测分辨率 */
export function countUnprobed(): number {
    const row = getDb()
        .prepare(
            `SELECT COUNT(*) AS c FROM (
                SELECT id FROM items WHERE width = 0 OR height = 0 GROUP BY id
             )`
        )
        .get() as { c: number }
    return Number(row?.c) || 0
}

/** 还没探测过分辨率的条目（只取还在的桶，避免给待整理/已整理的空文件浪费 ffprobe） */
export function listUnprobed(limit: number): { id: string; filePath: string }[] {
    const db = getDb()
    const rows = db
        .prepare(
            `SELECT id, library_id, file_path FROM items
             WHERE width = 0 OR height = 0
             LIMIT ?`
        )
        .all(limit) as unknown as { id: string; library_id: number; file_path: string }[]
    const folders = getLibraryFolderMap(db)
    return rows.map((row) => ({ id: row.id, filePath: toRuntimePath(row.file_path, folders.get(Number(row.library_id)) || '') }))
}
