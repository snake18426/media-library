/**
 * 媒体文件探测接口。
 * 两种用法：
 * 1) { key } —— 详情页的「重新识别」，强制重跑这一部的全部分集；
 * 2) { limit } —— 统计页的批量补探测，按返回的 remaining 决定是否继续调用。
 */
import { probePendingMedia, probeItemMedia } from '../../service/probe/mediaProbe.ts'
import { findMovieByRef } from '../../libs/findMovie.ts'

const MAX_BATCH = 200

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}

    // 单条重探：不受「签名没变就跳过」的约束，用户点了就重跑
    if (typeof body.key === 'string' && body.key) {
        const movie = findMovieByRef(body.key)
        if (!movie) {
            setResponseStatus(event, 404)
            return { error: true, msg: '影片不存在' }
        }
        const result = await probeItemMedia(movie.id)
        return { key: movie.id, ...result, ok: result.probed > 0 }
    }

    const limit = Math.min(Math.max(Number(body.limit) || 60, 1), MAX_BATCH)
    return probePendingMedia(limit, 4)
})
