/**
 * 视频流接口：按影片 ID + 分集序号读取本地文件，支持 HTTP Range。
 * 支持 Range 才能拖动进度条、按倍速流畅续播（浏览器会分段请求）。
 */
import fs from 'fs'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { resolveVideoParts, videoMimeType } from '../../libs/videoFile.ts'
import { resolveMediaFile } from '../../libs/securePath.ts'

/** 解析 Range 头，返回字节区间；格式非法或越界时返回 null（按整文件处理） */
function parseRange(header: string, total: number): { start: number; end: number } | null {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
    if (!match) return null
    const [, rawStart, rawEnd] = match
    if (rawStart === '' && rawEnd === '') return null

    // 「bytes=-500」表示最后 500 字节
    if (rawStart === '') {
        const length = Number(rawEnd)
        if (!Number.isFinite(length) || length <= 0) return null
        return { start: Math.max(0, total - length), end: total - 1 }
    }

    const start = Number(rawStart)
    if (!Number.isFinite(start) || start >= total) return null
    const end = rawEnd === '' ? total - 1 : Math.min(Number(rawEnd), total - 1)
    if (!Number.isFinite(end) || end < start) return null
    return { start, end }
}

export default defineEventHandler(async (event) => {
    try {
        const { key, part } = getQuery(event)
        if (typeof key !== 'string' || !key) return sendNoContent(event, 400)

        const movieInfo = findMovieByRef(key)
        if (!movieInfo) return sendNoContent(event, 404)

        const parts = resolveVideoParts(movieInfo)
        if (!parts.length) return sendNoContent(event, 404)
        const index = Number(part)
        const target = parts[Number.isFinite(index) && index >= 0 ? index : 0] ?? parts[0]

        const safePath = resolveMediaFile(target.filePath)
        if (!safePath) return sendNoContent(event, 403)

        const stat = await fs.promises.stat(safePath)
        const total = stat.size
        if (!total) return sendNoContent(event, 404)

        setHeader(event, 'Content-Type', videoMimeType(target.filePath))
        setHeader(event, 'Accept-Ranges', 'bytes')
        // 视频文件可能被整理流程改名 / 覆盖，不让浏览器长期缓存
        setHeader(event, 'Cache-Control', 'no-store')

        const rangeHeader = getHeader(event, 'range')
        if (!rangeHeader) {
            setHeader(event, 'Content-Length', total)
            return sendStream(event, fs.createReadStream(safePath))
        }

        const range = parseRange(rangeHeader, total)
        if (!range) {
            // Range 不可满足：按规范回 416 并告知总长度
            setResponseStatus(event, 416)
            setHeader(event, 'Content-Range', `bytes */${total}`)
            return ''
        }

        const { start, end } = range
        setResponseStatus(event, 206)
        setHeader(event, 'Content-Range', `bytes ${start}-${end}/${total}`)
        setHeader(event, 'Content-Length', end - start + 1)
        return sendStream(event, fs.createReadStream(safePath, { start, end }))
    } catch {
        return sendNoContent(event, 500)
    }
})
