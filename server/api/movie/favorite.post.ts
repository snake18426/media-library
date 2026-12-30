/**
 * 收藏 / 取消收藏：key 可以是 uid 或 md5 id。
 * body.collectionIds 有值时把影片放进这些片单；没传且用户还没有任何片单时，
 * 自动放进「默认收藏夹」，保证「点了心就一定能在片单里找到」。
 */
import { resolveItemId, setFavorite } from '../../db/items.ts'
import { ensureDefaultCollection, listCollections, setCollectionItem } from '../../db/collections.ts'
import { findMovieByRef } from '../../libs/findMovie.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const ref = String(body.key || body.id || '')
    if (!ref) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少影片 id')
    }

    const favorite = Boolean(body.favorite)
    const itemId = resolveItemId(ref) || ref
    const changed = setFavorite(ref, favorite)
    if (!changed) {
        setResponseStatus(event, 404)
        return useErrorRes('影片不存在，可能已被重新扫描')
    }

    let collectionIds: number[] = Array.isArray(body.collectionIds) ? body.collectionIds.map((id: unknown) => Number(id)).filter(Boolean) : []

    if (favorite) {
        if (!collectionIds.length && !listCollections().length) {
            collectionIds = [ensureDefaultCollection()].filter(Boolean)
        }
        for (const id of collectionIds) setCollectionItem(id, itemId, true)
    }

    // 内存里的对象同步一份，列表 / 详情页不用等下一次扫描
    const movie = findMovieByRef(ref)
    if (movie) movie.favorite = favorite
    return { favorite, collectionIds }
})
