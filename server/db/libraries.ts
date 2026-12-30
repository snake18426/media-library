/** 影片库 CRUD：一个库 = 一个目录，支持自定义增删改。 */
import { getDb, withTransaction } from './index.ts'
import { purgeItemIds } from './items.ts'
import { toRuntimePath, toStoredPath } from './pathStore.ts'
import { globalState } from '../libs/globalState.ts'

interface LibraryRow {
    id: number
    name: string
    folder: string
    display_mode?: string
    default_sort?: string
    default_order?: string
    sort_order: number
    created_at: number
    updated_at: number
    item_count?: number
}

/** 展示方式只认两个值，历史数据 / 脏数据一律回落到封面 */
const toDisplayMode = (value: unknown): Library['displayMode'] => (value === 'fanart' ? 'fanart' : 'poster')

/** 排序字段白名单：和列表接口 / 筛选栏保持一致，避免存进无效字段把列表排乱 */
const SORT_FIELDS = ['releaseDate', 'code', 'title', 'runtime', 'actors', 'director', 'series', 'studio', 'maker']
const toSortField = (value: unknown): string => (typeof value === 'string' && SORT_FIELDS.includes(value) ? value : 'code')
const toSortOrder = (value: unknown): Library['defaultOrder'] => (value === 'asc' ? 'asc' : 'desc')

const toLibrary = (row: LibraryRow): Library => ({
    id: row.id,
    name: row.name,
    folder: row.folder,
    displayMode: toDisplayMode(row.display_mode),
    defaultSort: toSortField(row.default_sort),
    defaultOrder: toSortOrder(row.default_order),
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    itemCount: row.item_count ?? 0
})

/** 库列表，带每个库的条目数；条目按 library_id 统计 */
export function listLibraries(): Library[] {
    const rows = getDb()
        .prepare(
            `SELECT l.*, (SELECT COUNT(*) FROM items i WHERE i.library_id = l.id) AS item_count
             FROM libraries l ORDER BY l.sort_order, l.id`
        )
        .all() as unknown as LibraryRow[]
    return rows.map(toLibrary)
}

export function getLibrary(id: number): Library | null {
    const row = getDb().prepare('SELECT * FROM libraries WHERE id = ?').get(id) as unknown as LibraryRow | undefined
    return row ? toLibrary(row) : null
}

export class LibraryError extends Error {}

/** 新建库：名称唯一、目录必填 */
export function createLibrary(input: {
    name: string
    folder: string
    displayMode?: Library['displayMode']
    defaultSort?: string
    defaultOrder?: Library['defaultOrder']
}): Library {
    const name = String(input.name || '').trim()
    const folder = String(input.folder || '').trim()
    if (!name) throw new LibraryError('库名不能为空')
    if (!folder) throw new LibraryError('库目录不能为空')

    const db = getDb()
    const exists = db.prepare('SELECT 1 FROM libraries WHERE name = ?').get(name)
    if (exists) throw new LibraryError('库名已存在')
    const max = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS value FROM libraries').get() as { value: number } | undefined
    const now = Date.now()
    const result = db
        .prepare(
            'INSERT INTO libraries (name, folder, display_mode, default_sort, default_order, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
            name,
            folder,
            toDisplayMode(input.displayMode),
            toSortField(input.defaultSort),
            toSortOrder(input.defaultOrder),
            (max?.value ?? 0) + 1,
            now,
            now
        )
    return getLibrary(Number(result.lastInsertRowid)) as Library
}

/** 修改库名 / 目录 / 类型 / 展示方式 / 排序 */
export function updateLibrary(
    id: number,
    patch: {
        name?: string
        folder?: string
        displayMode?: Library['displayMode']
        defaultSort?: string
        defaultOrder?: Library['defaultOrder']
        sortOrder?: number
    }
): Library {
    const current = getLibrary(id)
    if (!current) throw new LibraryError('库不存在')

    const name = patch.name === undefined ? current.name : String(patch.name).trim()
    const folder = patch.folder === undefined ? current.folder : String(patch.folder).trim()
    if (!name) throw new LibraryError('库名不能为空')
    if (!folder) throw new LibraryError('库目录不能为空')

    const duplicated = getDb().prepare('SELECT 1 FROM libraries WHERE name = ? AND id <> ?').get(name, id)
    if (duplicated) throw new LibraryError('库名已存在')

    const displayMode = patch.displayMode === undefined ? current.displayMode : toDisplayMode(patch.displayMode)
    const defaultSort = patch.defaultSort === undefined ? current.defaultSort : toSortField(patch.defaultSort)
    const defaultOrder = patch.defaultOrder === undefined ? current.defaultOrder : toSortOrder(patch.defaultOrder)
    getDb()
        .prepare(
            'UPDATE libraries SET name = ?, folder = ?, display_mode = ?, default_sort = ?, default_order = ?, sort_order = ?, updated_at = ? WHERE id = ?'
        )
        .run(name, folder, displayMode, defaultSort, defaultOrder, patch.sortOrder ?? current.sortOrder, Date.now(), id)
    if (folder !== current.folder) {
        // 条目在库里存的是相对路径，改库目录后只需把内存里的绝对路径按新根目录重算
        for (const movie of globalState.movies) {
            if (movie.libraryId !== id) continue
            movie.sourceFolder = toRuntimePath(toStoredPath(movie.sourceFolder || '', current.folder), folder)
            movie.filePath = toRuntimePath(toStoredPath(movie.filePath || '', current.folder), folder)
            movie.folder = toRuntimePath(toStoredPath(movie.folder || '', current.folder), folder)
        }
    }
    return getLibrary(id) as Library
}

/** 删除库：库内条目及其关联数据一并清理，磁盘上的媒体文件不动 */
export function deleteLibrary(id: number): boolean {
    const db = getDb()
    const exists = db.prepare('SELECT 1 FROM libraries WHERE id = ?').get(id)
    if (!exists) return false
    withTransaction(db, () => {
        const ids = (db.prepare('SELECT id FROM items WHERE library_id = ?').all(id) as unknown as { id: string }[]).map((row) => row.id)
        purgeItemIds(db, ids)
        db.prepare('DELETE FROM libraries WHERE id = ?').run(id)
    })
    globalState.movies = globalState.movies.filter((movie) => movie.libraryId !== id)
    return true
}

/** 首次启动的种子库：优先沿用旧 JSON 里的目录，否则给 ./media */
/** 按传入顺序重写 sort_order（1..n），首页与顶栏下拉都按它排 */
export function reorderLibraries(ids: number[]): void {
    const db = getDb()
    const update = db.prepare('UPDATE libraries SET sort_order = ?, updated_at = ? WHERE id = ?')
    const now = Date.now()
    ids.forEach((id, index) => update.run(index + 1, now, id))
}
