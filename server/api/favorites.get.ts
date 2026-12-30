/**
 * 收藏 / 片单内容：返回影片对象列表。
 * 不传 collectionId → 所有收藏；传了 → 该片单里的影片。
 */
import { listCollectionItemIds } from '../db/collections.ts'
import { listFavoriteIds } from '../db/items.ts'
import { findMovieByRef } from '../libs/findMovie.ts'

export default defineEventHandler((event) => {
    const collectionId = Number(getQuery(event).collectionId) || 0
    const ids = collectionId ? listCollectionItemIds(collectionId) : listFavoriteIds()
    const list = ids.map((id) => findMovieByRef(id)).filter((item): item is MovieListItem => Boolean(item))

    // 片单按加入时间倒序（listCollectionItemIds 已经排好），收藏按入库时间倒序
    if (!collectionId) list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
    return { list, total: list.length }
})
