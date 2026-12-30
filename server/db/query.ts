/**
 * 列表查询：把筛选 / 搜索 / 排序 / 分页下沉到 SQL。
 *
 * 旧实现是把 globalState.movies 全量读进内存再 filter + sort + splice，
 * 上千部之后每次翻页都要扫全表。这里按库 / 类型 / 收藏 / 标签 / 演员 / 关键词
 * 拼 WHERE，count 与分页 select 各走一次索引，内存只保留当前页。
 */
import { getDb, getLibraryFolderMap } from './index.ts'
import { rowToItem, type ItemRow } from './items.ts'
import { loadCreditsForItemIds } from './itemActors.ts'

type SqlValue = string | number | null

export interface ItemQueryOptions {
    /** 限定媒体库；不传 = 全部库 */
    libraryId?: number
    /** 有码 / 无码 / 全部 */
    type?: 'all' | 'censored' | 'uncensored'
    favoriteOnly?: boolean
    tagId?: number
    /** 演员搜索解析出的演员 id 列表；空数组表示演员搜索无命中 */
    actorIds?: number[]
    searchType?: string
    searchKey?: string
    sort?: string
    order?: 'asc' | 'desc'
    page?: number
    pageSize?: number
}

export interface ItemQueryResult {
    list: MovieListItem[]
    /** 库 + 类型口径下的总数（不含关键词 / 标签 / 收藏筛选） */
    total: number
    /** 全部筛选条件命中的条数（分页用） */
    filtered: number
}

/** 可直接落到 items 列上的搜索字段 */
const SCALAR_SEARCH: Record<string, string> = {
    code: 'code',
    title: 'title',
    fileName: 'file_name',
    releaseDate: 'release_date',
    director: 'director',
    series: 'series',
    studio: 'studio',
    maker: 'maker'
}

/** 排序字段白名单：映射到列，未命中回落到 code，避免把外部字段拼进 SQL */
const SORT_COLUMN: Record<string, string> = {
    code: 'code',
    title: 'title',
    fileName: 'file_name',
    releaseDate: 'release_date',
    director: 'director',
    series: 'series',
    studio: 'studio',
    maker: 'maker',
    runtime: 'runtime',
    fileSize: 'file_size',
    score: 'score',
    favorite: 'favorite',
    width: 'width',
    height: 'height',
    addedAt: 'added_at'
}

export function queryItems(options: ItemQueryOptions): ItemQueryResult {
    const db = getDb()
    const { libraryId, type, favoriteOnly, tagId, actorIds, searchType, searchKey } = options

    const baseWhere: string[] = []
    const baseParams: SqlValue[] = []

    // 库归属：library_id 非空且必属于已存在的库，直接精确匹配
    if (libraryId) {
        baseWhere.push('i.library_id = ?')
        baseParams.push(libraryId)
    }

    if (type === 'censored') baseWhere.push('i.uncensored = 0')
    else if (type === 'uncensored') baseWhere.push('i.uncensored = 1')

    if (favoriteOnly) baseWhere.push('i.favorite = 1')

    // 关键词 / 标签 / 演员属于「筛选后」条件，只参与 filtered 计数与最终列表
    const filterWhere: string[] = []
    const filterParams: SqlValue[] = []

    if (tagId) {
        filterWhere.push('EXISTS (SELECT 1 FROM item_tags it WHERE it.item_id = i.id AND it.tag_id = ?)')
        filterParams.push(tagId)
    }

    const needle = String(searchKey || '').trim().toLowerCase()

    if (needle) {
        // 按署名（credit_name）模糊匹配演员，对应原内存比对 item.actors 数组
        const actorNameCondition = (): string =>
            `EXISTS (SELECT 1 FROM item_actors ia WHERE ia.item_id = i.id AND LOWER(ia.credit_name) LIKE LOWER(?))`
        const genreCondition = (): string =>
            `EXISTS (SELECT 1 FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id = i.id AND LOWER(t.name) LIKE LOWER(?))`

        switch (searchType) {
            case 'actors': {
                // 演员检索走「主名 + 别名」解析出的 actor id，兼容改名 / 别名
                if (!actorIds || actorIds.length === 0) {
                    return { list: [], total: count(baseWhere, baseParams), filtered: 0 }
                }
                const placeholders = actorIds.map(() => '?').join(',')
                filterWhere.push(`EXISTS (SELECT 1 FROM item_actors ia WHERE ia.item_id = i.id AND ia.actor_id IN (${placeholders}))`)
                filterParams.push(...actorIds)
                break
            }
            case 'genres':
                filterWhere.push(genreCondition())
                filterParams.push(`%${needle}%`)
                break
            case 'all': {
                const scalarColumns = Object.values(SCALAR_SEARCH)
                const scalar = scalarColumns.map((column) => `LOWER(i.${column}) LIKE LOWER(?)`).join(' OR ')
                const orParts: string[] = [`(${scalar})`, actorNameCondition(), genreCondition()]
                for (let i = 0; i < scalarColumns.length; i++) filterParams.push(`%${needle}%`)
                filterParams.push(`%${needle}%`, `%${needle}%`)
                filterWhere.push(`(${orParts.join(' OR ')})`)
                break
            }
            default: {
                const column = SCALAR_SEARCH[searchType || '']
                if (column) {
                    filterWhere.push(`LOWER(i.${column}) LIKE LOWER(?)`)
                    filterParams.push(`%${needle}%`)
                }
            }
        }
    }

    const total = count(baseWhere, baseParams)
    const where = [...baseWhere, ...filterWhere]
    const params = [...baseParams, ...filterParams]

    const sortColumn = SORT_COLUMN[options.sort || 'code'] || 'code'
    const order = options.order === 'asc' ? 'ASC' : 'DESC'
    const page = Math.max(1, Number(options.page) || 1)
    // 分页大小封顶 100：避免前端误传超大 pageSize 一次把整张表拉进内存
    const pageSize = Math.min(100, Math.max(1, Number(options.pageSize) || 20))
    const offset = (page - 1) * pageSize

    const rows = db
        .prepare(
            `SELECT i.* FROM items i
             ${whereClause(where)}
             ORDER BY i.${sortColumn} ${order}, i.id ${order}
             LIMIT ? OFFSET ?`
        )
        .all(...params, pageSize, offset) as unknown as ItemRow[]

    const folders = getLibraryFolderMap(db)
    const list = rows.map((row) => rowToItem(row, folders.get(Number(row.library_id)) || ''))
    const credits = loadCreditsForItemIds(db, list.map((item) => item.id))
    for (const item of list) item.actors = credits.get(item.id) || []

    return { list, total, filtered: count(where, params) }
}

function whereClause(where: string[]): string {
    return where.length ? `WHERE ${where.join(' AND ')}` : ''
}

function count(where: string[], params: SqlValue[]): number {
    const db = getDb()
    const row = db.prepare(`SELECT COUNT(*) AS c FROM items i ${whereClause(where)}`).get(...params) as { c: number } | undefined
    return Number(row?.c) || 0
}
