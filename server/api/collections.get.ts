/** 片单列表：带每单影片数；传 itemId 时额外返回该影片已在哪些片单里。 */
import { listCollectionIdsOfItem, listCollections } from '../db/collections.ts'
import { countFavorites, resolveItemId } from '../db/items.ts'

export default defineEventHandler((event) => {
    const ref = String(getQuery(event).itemId || '')
    const itemId = ref ? resolveItemId(ref) || ref : ''
    return {
        list: listCollections(),
        favoriteCount: countFavorites(),
        memberOf: itemId ? listCollectionIdsOfItem(itemId) : []
    }
})
