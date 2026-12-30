/** 字幕接口：把外挂 / 内嵌字幕以 WebVTT 返回，供 <track> 或 MSE 播放使用。 */
import { findMovieByRef } from '../../libs/findMovie.ts'
import { resolveVideoParts } from '../../libs/videoFile.ts'
import { resolveMediaFile } from '../../libs/securePath.ts'
import { probeVideoAsync } from '../../libs/ffmpeg.ts'
import { listSubtitleTracks, loadSubtitleVtt } from '../../libs/subtitles.ts'

export default defineEventHandler(async (event) => {
    const { key, part, track } = getQuery(event)
    if (typeof key !== 'string' || !key) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少影片标识')
    }
    const movieInfo = findMovieByRef(key)
    if (!movieInfo) {
        setResponseStatus(event, 404)
        return useErrorRes('影片不存在')
    }
    const parts = resolveVideoParts(movieInfo)
    const index = Number(part)
    const target = parts[Number.isFinite(index) && index >= 0 ? index : 0] ?? parts[0]
    if (!target) {
        setResponseStatus(event, 404)
        return useErrorRes('找不到可播放的视频文件')
    }

    const safePath = resolveMediaFile(target.filePath)
    if (!safePath) {
        setResponseStatus(event, 403)
        return useErrorRes('文件不在已注册媒体库目录内')
    }

    const probe = await probeVideoAsync(safePath)
    const tracks = listSubtitleTracks(safePath, probe)
    const wanted = tracks.find((item) => item.id === track) || tracks.find((item) => !item.bitmap)
    if (!wanted) {
        setResponseStatus(event, 404)
        return useErrorRes('没有可用字幕')
    }

    try {
        const content = await loadSubtitleVtt(safePath, wanted)
        setHeader(event, 'Content-Type', 'text/vtt; charset=utf-8')
        setHeader(event, 'Cache-Control', 'no-store')
        return content
    } catch (err) {
        setResponseStatus(event, 415)
        return useErrorRes(err instanceof Error ? err.message : '字幕读取失败')
    }
})
