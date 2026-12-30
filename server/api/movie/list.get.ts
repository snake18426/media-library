/** 影片库列表接口：按库 / 类型 / 关键词 / 标签 / 收藏筛选，排序分页全部下沉 SQL。 */
import { globalState } from '../../libs/globalState.ts'
import { getLibrary } from '../../db/libraries.ts'
import { queryItems } from '../../db/query.ts'
import { getDb } from '../../db/index.ts'
import { resolveActorIdsByName } from '../../db/itemActors.ts'

// 查询参数契约（均为英文枚举）：
// libraryId: 影片库 id；不传则浏览全部
// type: all | censored | uncensored；指定库时默认取库本身的类型，不指定库默认合并
// searchType: all | code | title | fileName | actors | genres | releaseDate | director | series | maker | studio
// sort: 上述字段名；order: desc | asc
export default defineEventHandler((event) => {
    const query = getQuery(event)
    const libraryId = Number(query.libraryId) || 0
    const library = libraryId ? getLibrary(libraryId) : null
    const type = typeof query.type === 'string' && query.type ? query.type : 'all'
    const searchType = typeof query.searchType === 'string' ? query.searchType : 'all'
    // 只看收藏：'1' / 'true' 都算开
    const favoriteOnly = query.favorite === '1' || query.favorite === 'true'
    const searchKey = typeof query.searchKey === 'string' ? query.searchKey : ''
    const sort = typeof query.sort === 'string' ? query.sort : 'code'
    const order = typeof query.order === 'string' ? query.order : ''
    const page = Number(query.page) || 1
    const pageSize = Number(query.pageSize) || 20
    // 按标签筛：走关联表取精确的影片 id（名字包含匹配会把「剧情」也算进「剧情片」）
    const tagId = Number(query.tagId) || 0

    if (libraryId && !library) {
        setResponseStatus(event, 404)
        return { list: [], page: 1, pageSize, total: 0, filtered: 0, state: globalState.currentStatus }
    }

    // 演员搜索：先把名字（主名 + 别名）解析成演员 id，再由 SQL 走关联表
    const actorIds =
        searchType === 'actors' && searchKey ? resolveActorIdsByName(getDb(), searchKey) : undefined

    const result = queryItems({
        libraryId: libraryId || undefined,
        type: type === 'censored' || type === 'uncensored' ? type : 'all',
        favoriteOnly,
        tagId: tagId || undefined,
        actorIds,
        searchType,
        searchKey,
        sort,
        order: order === 'asc' ? 'asc' : 'desc',
        page,
        pageSize
    })

    return {
        state: globalState.currentStatus,
        list: result.list,
        page,
        pageSize,
        total: result.total,
        filtered: result.filtered
    }
})
