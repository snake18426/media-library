/**
 * 条目持久化：扫描 / 刮削结果的唯一落库入口。
 * 内存里的列表仍然保留（页面直接读），但每次变更都会同步写库，
 * 启动时再从库里回填，避免重启一次就丢整个库。
 */
import { getDb, withTransaction, getLibraryFolderById, getLibraryFolderMap } from './index.ts'
import { toRuntimePath, toStoredPath } from './pathStore.ts'
import { loadAllItemCredits, syncItemActors } from './itemActors.ts'
import { refreshTagCounts, syncItemTags } from './itemTags.ts'


export interface ItemRow {
    id: string
    uid: number
    favorite: number
    width: number
    height: number
    library_id: number
    title: string
    code: string
    plot: string
    release_date: string
    runtime: string
    series: string
    director: string
    studio: string
    maker: string
    score: string
    source_url: string
    actors: string
    genres: string
    source_folder: string
    source_file_name: string
    file_path: string
    in_subfolder: number
    file_name: string
    extension: string
    uncensored: number
    ai_uncensored: number
    chinese_subtitle: number
    multi_part: number
    has_poster: number
    has_fanart: number
    has_images: number
    has_metadata: number
    organized: number
    folder: string
    file_size: number
    fanart_url: string
    poster_url: string
    fingerprint: string
    added_at: number
    updated_at: number
}

/** 数据库列 → 内存字段的映射，insert / update / select 共用一份，避免漏字段 */
const STORED_PATH_COLUMNS = new Set(['source_folder', 'file_path', 'folder'])
const COLUMNS: { column: string; read: (row: ItemRow) => unknown; write: (item: MovieListItem) => unknown }[] = [
    { column: 'title', read: (row) => row.title, write: (item) => item.title || '' },
    { column: 'code', read: (row) => row.code, write: (item) => item.code || '' },
    { column: 'plot', read: (row) => row.plot, write: (item) => item.plot || '' },
    { column: 'release_date', read: (row) => row.release_date, write: (item) => item.releaseDate || '' },
    { column: 'runtime', read: (row) => row.runtime, write: (item) => item.runtime || '' },
    { column: 'series', read: (row) => row.series, write: (item) => item.series || '' },
    { column: 'director', read: (row) => row.director, write: (item) => item.director || '' },
    { column: 'studio', read: (row) => row.studio, write: (item) => item.studio || '' },
    { column: 'maker', read: (row) => row.maker, write: (item) => item.maker || '' },
    { column: 'score', read: (row) => row.score, write: (item) => item.score || '' },
    { column: 'source_url', read: (row) => row.source_url, write: (item) => item.sourceUrl || '' },
    { column: 'genres', read: (row) => parseList(row.genres), write: (item) => JSON.stringify(item.genres || []) },
    { column: 'source_folder', read: (row) => row.source_folder, write: (item) => item.sourceFolder || '' },
    { column: 'source_file_name', read: (row) => row.source_file_name, write: (item) => item.sourceFileName || '' },
    { column: 'file_path', read: (row) => row.file_path, write: (item) => item.filePath || '' },
    { column: 'in_subfolder', read: (row) => Boolean(row.in_subfolder), write: (item) => (item.inSubfolder ? 1 : 0) },
    { column: 'file_name', read: (row) => row.file_name, write: (item) => item.fileName || '' },
    { column: 'extension', read: (row) => row.extension, write: (item) => item.extension || '' },
    { column: 'uncensored', read: (row) => Boolean(row.uncensored), write: (item) => (item.uncensored ? 1 : 0) },
    { column: 'ai_uncensored', read: (row) => Boolean(row.ai_uncensored), write: (item) => (item.aiUncensored ? 1 : 0) },
    { column: 'chinese_subtitle', read: (row) => Boolean(row.chinese_subtitle), write: (item) => (item.chineseSubtitle ? 1 : 0) },
    { column: 'multi_part', read: (row) => Boolean(row.multi_part), write: (item) => (item.multiPart ? 1 : 0) },
    { column: 'has_poster', read: (row) => Boolean(row.has_poster), write: (item) => (item.hasPoster ? 1 : 0) },
    { column: 'has_fanart', read: (row) => Boolean(row.has_fanart), write: (item) => (item.hasFanart ? 1 : 0) },
    { column: 'has_images', read: (row) => Boolean(row.has_images), write: (item) => (item.hasImages ? 1 : 0) },
    { column: 'has_metadata', read: (row) => Boolean(row.has_metadata), write: (item) => (item.hasMetadata ? 1 : 0) },
    { column: 'organized', read: (row) => Boolean(row.organized), write: (item) => (item.organized ? 1 : 0) },
    { column: 'folder', read: (row) => row.folder, write: (item) => item.folder || '' },
    { column: 'file_size', read: (row) => row.file_size, write: (item) => item.fileSize || 0 },
    { column: 'fanart_url', read: (row) => row.fanart_url, write: (item) => item.fanartUrl || '' },
    { column: 'poster_url', read: (row) => row.poster_url, write: (item) => item.posterUrl || '' }
]

function parseList(value: string): string[] {
    try {
        const parsed = JSON.parse(value)
        return Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
        return []
    }
}

/** 把 items 表的一行还原成影片对象；库内路径相对存储，这里按库根目录还原为绝对路径 */
export const rowToItem = (row: ItemRow, libraryFolder: string): MovieListItem => {
    const item = {
        id: row.id,
        uid: row.uid || undefined,
        favorite: Boolean(row.favorite),
        width: row.width || undefined,
        height: row.height || undefined,
        fingerprint: row.fingerprint,
        libraryId: row.library_id,
        addedAt: row.added_at
    } as unknown as MovieListItem
    for (const column of COLUMNS) {
        Object.assign(item, { [toCamel(column.column)]: column.read(row) })
    }
    item.sourceFolder = toRuntimePath(row.source_folder, libraryFolder)
    item.filePath = toRuntimePath(row.file_path, libraryFolder)
    item.folder = toRuntimePath(row.folder, libraryFolder)
    return item
}

const COLUMN_TO_FIELD: Record<string, keyof MovieListItem> = {
    release_date: 'releaseDate',
    source_url: 'sourceUrl',
    source_folder: 'sourceFolder',
    source_file_name: 'sourceFileName',
    file_path: 'filePath',
    in_subfolder: 'inSubfolder',
    file_name: 'fileName',
    ai_uncensored: 'aiUncensored',
    chinese_subtitle: 'chineseSubtitle',
    multi_part: 'multiPart',
    has_poster: 'hasPoster',
    has_fanart: 'hasFanart',
    has_images: 'hasImages',
    has_metadata: 'hasMetadata',
    file_size: 'fileSize',
    fanart_url: 'fanartUrl',
    poster_url: 'posterUrl'
}

function toCamel(column: string): keyof MovieListItem {
    return COLUMN_TO_FIELD[column] || (column as keyof MovieListItem)
}

const insertSql = (() => {
    const names = COLUMNS.map((column) => column.column)
    const params = COLUMNS.map((column) => `$${column.column}`)
    // 注意：uid / favorite / width / height 不在 COLUMNS 里。
    // uid 单独写入；另外三个「只增不改」——重新扫描 upsert 时不能被 Movie() 的空值覆盖，
    // 只能由收藏接口 / 探测任务用专门的 UPDATE 语句改。
    const updates = COLUMNS.map((column) => `${column.column} = excluded.${column.column}`)
    return `INSERT INTO items (id, uid, library_id, fingerprint, added_at, updated_at, ${names.join(', ')})
            VALUES ($id, $uid, $libraryId, $fingerprint, $now, $now, ${params.join(', ')})
            ON CONFLICT(id) DO UPDATE SET library_id = COALESCE(excluded.library_id, library_id), fingerprint = excluded.fingerprint,
                updated_at = excluded.updated_at, ${updates.join(', ')}`
})()

/**
 * 取这条影片的 uid：同一路径沿用原号，新文件才领新号。
 * md5 已经删掉，路径就是唯一身份；item.id 直接存 uid 的字符串形式。
 */
/**
 * 已分配但还没落库的最大 uid。
 *
 * 为什么需要：扫描时是先给整批影片分配 uid（filterVideos），最后才一次性写库。
 * 只读 MAX(uid) 的话，一批 52 个文件在落库前读到的都是同一个「当前最大值 + 1」，
 * 于是整批撞成一个 id —— 实测一个库扫出 52 个视频、库里只剩 1 条。
 */
let reservedUid = 0
/** 本次进程里「已分配但还没落库」的路径 → uid：同一路径反复分配要拿到同一个号 */
const reservedPaths = new Map<string, number>()

export function allocateUid(filePath: string, libraryId?: number, libraryFolder?: string): number {
    const db = getDb()
    if (filePath) {
        const withLibrary = Boolean(libraryId && libraryFolder !== undefined)
        const stored = withLibrary ? toStoredPath(filePath, libraryFolder as string) : filePath
        const key = withLibrary ? `${libraryId}\u0000${stored}` : filePath
        const hit = withLibrary
            ? (db.prepare('SELECT uid FROM items WHERE library_id = ? AND file_path = ? LIMIT 1').get(libraryId as number, stored) as { uid: number } | undefined)
            : (db.prepare('SELECT uid FROM items WHERE file_path = ? LIMIT 1').get(filePath) as { uid: number } | undefined)
        if (hit?.uid) return Number(hit.uid)
        const reserved = reservedPaths.get(key)
        if (reserved) return reserved
    }
    const dbMax = (db.prepare('SELECT COALESCE(MAX(uid), 0) AS next FROM items').get() as { next: number }).next
    const next = Math.max(Number(dbMax) || 0, reservedUid) + 1
    reservedUid = next
    // 扫描几十上百个文件时这张表很小；超过上限就清一次，避免进程长期跑着慢慢涨
    if (reservedPaths.size > 5000) reservedPaths.clear()
    if (filePath) {
        const withLibrary = Boolean(libraryId && libraryFolder !== undefined)
        const stored = withLibrary ? toStoredPath(filePath, libraryFolder as string) : filePath
        reservedPaths.set(withLibrary ? `${libraryId}\u0000${stored}` : filePath, next)
    }
    return next
}

const ensureUid = (db: ReturnType<typeof getDb>, item: MovieListItem, libraryFolder: string): number => {
    const uid = item.uid || allocateUid(item.filePath, item.libraryId, libraryFolder)
    item.uid = uid
    item.id = String(uid)
    return uid
}

/** node:sqlite 的命名参数只接受这几种值类型 */
type SqlValue = string | number | bigint | null | Uint8Array

function toParams(item: MovieListItem, now: number, libraryFolder: string): Record<string, SqlValue> {
    const params: Record<string, SqlValue> = {
        $id: item.id,
        $uid: item.uid || 0,
        $libraryId: item.libraryId as number,
        // 老数据没有 fingerprint 时退回文件大小，下一次扫描会补成 size-mtime
        $fingerprint: item.fingerprint || `${item.fileSize || 0}`,
        $now: now
    }
    for (const column of COLUMNS) {
        const raw = column.write(item)
        const value = STORED_PATH_COLUMNS.has(column.column) ? toStoredPath(String(raw || ''), libraryFolder) : raw
        params[`$${column.column}`] = value as SqlValue
    }
    return params
}

/** 删除若干条目及其关联数据（item_files / 演员 / 标签 / 播放进度 / 片单），并重算受影响的标签计数 */
export function purgeItemIds(db: ReturnType<typeof getDb>, ids: string[]): void {
    const list = [...new Set(ids.filter(Boolean))]
    if (!list.length) return
    const tagIds = new Set<number>()
    const chunkSize = 400
    for (let start = 0; start < list.length; start += chunkSize) {
        const chunk = list.slice(start, start + chunkSize)
        const placeholders = chunk.map(() => '?').join(', ')
        for (const row of db.prepare(`SELECT tag_id FROM item_tags WHERE item_id IN (${placeholders})`).all(...chunk) as unknown as { tag_id: number }[]) {
            tagIds.add(Number(row.tag_id))
        }
        for (const table of ['item_files', 'item_actors', 'item_tags', 'play_state', 'collection_items']) {
            db.prepare(`DELETE FROM ${table} WHERE item_id IN (${placeholders})`).run(...chunk)
        }
        db.prepare(`DELETE FROM items WHERE id IN (${placeholders})`).run(...chunk)
    }
    if (tagIds.size) refreshTagCounts(db, tagIds)
}

/** 按库整批覆盖：只替换该库的行，其他库的记录原样保留（扫描一个库时用） */
export function persistLibraryMovies(libraryId: number, list: MovieListItem[]): void {
    const db = getDb()
    const libraryFolder = getLibraryFolderById(libraryId, db)
    if (libraryFolder === null) throw new Error(`媒体库不存在：${libraryId}`)
    const now = Date.now()
    const items = list.filter((item) => item.id).map((item) => ({ ...item, libraryId }))

    withTransaction(db, () => {
        const oldIds = (db.prepare('SELECT id FROM items WHERE library_id = ?').all(libraryId) as unknown as { id: string }[]).map((row) => row.id)
        const keepIds = new Set(items.map((item) => item.id))
        const removed = oldIds.filter((id) => !keepIds.has(id))
        if (removed.length) purgeItemIds(db, removed)
        if (items.length) {
            const keep = [...keepIds]
            const placeholders = keep.map(() => '?').join(', ')
            db.prepare(`DELETE FROM items WHERE library_id = ? AND id NOT IN (${placeholders})`).run(libraryId, ...keep)
        } else {
            db.prepare('DELETE FROM items WHERE library_id = ?').run(libraryId)
        }
        const insert = db.prepare(insertSql)
        for (const item of items) {
            ensureUid(db, item, libraryFolder)
            insert.run(toParams(item, now, libraryFolder))
        }
        db.exec('DELETE FROM item_actors WHERE item_id NOT IN (SELECT id FROM items)')
        db.exec('DELETE FROM item_tags WHERE item_id NOT IN (SELECT id FROM items)')
        syncItemActors(db, items.map((item) => ({ id: item.id, actors: item.actors })))
        syncItemTags(db, items.map((item) => ({ id: item.id, genres: item.genres })))
    })
}

/** 单条写入（扫描入库、编辑、整理后局部更新） */
export function upsertItem(item: MovieListItem): void {
    if (!item.id) return
    const db = getDb()
    const libraryId = item.libraryId
    if (!libraryId) throw new Error('条目缺少所属媒体库')
    const libraryFolder = getLibraryFolderById(libraryId, db)
    if (libraryFolder === null) throw new Error(`媒体库不存在：${libraryId}`)
    ensureUid(db, item, libraryFolder)
    db.prepare(insertSql).run(toParams(item, Date.now(), libraryFolder))
    syncItemActors(db, [{ id: item.id, actors: item.actors }])
    syncItemTags(db, [{ id: item.id, genres: item.genres }])
}

/** 收藏总数（同一部可能同时出现在两个桶里，按 id 去重） */
export function countFavorites(): number {
    const row = getDb().prepare('SELECT COUNT(DISTINCT id) AS c FROM items WHERE favorite = 1').get() as { c: number }
    return Number(row?.c) || 0
}

/** 所有收藏条目的 id（收藏页按此过滤内存列表） */
export function listFavoriteIds(): string[] {
    const rows = getDb().prepare('SELECT DISTINCT id FROM items WHERE favorite = 1').all() as unknown as { id: string }[]
    return rows.map((row) => row.id)
}

/** 影片的内部键就是 uid 的字符串形式；传进来什么（uid / 旧链接里的 id）都原样返回 */
export function resolveItemId(ref: string): string | null {
    return ref || null
}

/** 收藏 / 取消收藏：uid 与 id 都可以，返回受影响的行数（多个桶同时更新） */
export function setFavorite(ref: string, favorite: boolean): number {
    const id = resolveItemId(ref)
    if (!id) return 0
    const result = getDb().prepare('UPDATE items SET favorite = ?, updated_at = ? WHERE id = ?').run(favorite ? 1 : 0, Date.now(), id)
    return Number(result.changes || 0)
}

/** 写入分辨率（探测任务用；不动其他字段） */
export function setVideoSize(id: string, width: number, height: number): void {
    if (!id || !width || !height) return
    getDb().prepare('UPDATE items SET width = ?, height = ?, updated_at = ? WHERE id = ?').run(width, height, Date.now(), id)
}

/** 删掉一条（整理成功后移出待整理也用它） */
export function removeItem(id: string): void {
    getDb().prepare('DELETE FROM items WHERE id = ?').run(id)
}

/**
 * 彻底删掉一个条目及其关联数据。
 * v10 之后 items.id 就是 uid 的字符串，播放进度与片单成员也用同一个键，
 * 所以一个 id 就能把四张表清干净；不清理的话「删除后重新扫描入库」
 * 会把旧的播放进度和片单关系一并带回来。
 */
export function purgeItem(id: string): void {
    if (!id) return
    purgeItemIds(getDb(), [id])
}

/**
 * items.actors 不再落库，改成派生字段：
 * 从 item_actors 的 credit_name 还原成「这部片对她的署名」，一次性查出来再逐条注入。
 * 这样刮削的前后对比、扫描建档、NFO 回写这些老流程都不用改。
 */
const hydrateActors = (items: MovieListItem[]): MovieListItem[] => {
    if (!items.length) return items
    const credits = loadAllItemCredits(getDb())
    for (const item of items) item.actors = credits.get(item.id) || []
    return items
}

/** 读全部条目（媒体库里的片子 + 还没整理的，放在一起） */
export function loadMovies(): MovieListItem[] {
    const db = getDb()
    const rows = db.prepare('SELECT * FROM items ORDER BY code').all() as unknown as ItemRow[]
    const folders = getLibraryFolderMap(db)
    return hydrateActors(rows.map((row) => rowToItem(row, folders.get(Number(row.library_id)) || '')))
}

/** 统计（用于启动日志与健康检查）：总数 / 已整理数 */
export function countItems(): { total: number; organized: number } {
    const db = getDb()
    const total = (db.prepare('SELECT COUNT(*) AS value FROM items').get() as { value: number } | undefined)?.value ?? 0
    const organized = (db.prepare('SELECT COUNT(*) AS value FROM items WHERE organized = 1').get() as { value: number } | undefined)?.value ?? 0
    return { total: Number(total), organized: Number(organized) }
}
