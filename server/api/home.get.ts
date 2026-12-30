/** 首页数据：继续观看 + 最近添加 + 概览统计。 */
import { dailyPicks, homeStats, libraryRandom, listRecentlyAdded, randomItem } from '../db/home.ts'
import { listLibraries } from '../db/libraries.ts'

export default defineEventHandler((event) => {
    const { limit } = getQuery(event)
    const size = Math.min(24, Math.max(4, Number(limit) || 12))

    // 分库随机推荐：每个库刷一屏，库多的自然多几行
    const sections = listLibraries()
        .map((library) => {
            // 两种都铺两行：横版 5 列 × 2 = 10 部，竖版 8 列 × 2 = 16 部，行尾不留零头
            const pick = library.displayMode === 'fanart' ? 10 : 16
            return {
                library: { id: library.id, name: library.name, displayMode: library.displayMode },
                items: libraryRandom(library.id, pick),
                total: library.itemCount || 0
            }
        })
        .filter((section) => section.items.length > 0)

    return {
        /** 每日全站随机推荐，给首页轮播用 */
        daily: dailyPicks(5),
        /** 各媒体库随机推荐 */
        sections,
        recent: listRecentlyAdded(size),
        /** 随机一部，给「随机看看」用 */
        random: randomItem(),
        stats: {
            ...homeStats(),
            libraryCount: listLibraries().length
        }
    }
})
