/** 继续观看：按最近播放时间倒序，返回全部未看完的条目（历史页用）。 */
import { listContinueWatching } from '../db/home.ts'

export default defineEventHandler((event) => {
    const { limit } = getQuery(event)
    const size = Math.min(120, Math.max(4, Number(limit) || 60))

    const list = listContinueWatching(size).map((entry) => ({
        ...entry.movie,
        progress: {
            position: entry.position,
            duration: entry.duration,
            partIndex: entry.partIndex,
            updatedAt: entry.updatedAt,
            percent: entry.duration > 0 ? Math.min(1, entry.position / entry.duration) : 0
        }
    }))

    return { list, total: list.length }
})
