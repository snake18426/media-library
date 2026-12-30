/** 图片接口：按影片 ID 读取本地 poster / fanart，支持同名图片与按宽度缩放缓存。 */
import fs from 'fs'
import path from 'path'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { imageMimeType, resolveItemImage, type ItemImageKind } from '../../libs/itemImage.ts'
import { createCanvas, loadImageAuto, type Image as CanvasImage } from '../../libs/canvas.ts'
import { readThumb } from '../../service/thumbs.ts'

const allowedImageNames = new Set(['poster', 'fanart'])

/** 缩放结果内存缓存：列表页会反复请求同一批图，不缓存等于每次都重解码 */
const cache = new Map<string, Buffer>()
const CACHE_LIMIT = 160

const remember = (key: string, buffer: Buffer): void => {
    cache.set(key, buffer)
    if (cache.size > CACHE_LIMIT) {
        const oldest = cache.keys().next().value
        if (oldest) cache.delete(oldest)
    }
}

/**
 * 缩放到指定宽度（只缩不放）。
 * 已经比目标还窄时直接返回原文件，避免无损放大反而变糊；
 * Windows 下 node-canvas 的 loadImage 用窄字符打开文件，中文路径会 ENOENT，
 * 所以统一先读成 Buffer 再解码。
 */
const resizeToWidth = async (imagePath: string, width: number): Promise<{ buffer: Buffer; mime: string }> => {
    const original = await fs.promises.readFile(imagePath)
    const mime = imageMimeType(imagePath)
    /*
     * node-canvas 解不了 WebP / 动图。数据源常把 WebP 存成 fanart.jpg，
     * 这时原图直接回给浏览器（它认得），比抛 500 好得多。
     */
    let image: CanvasImage
    try {
        image = await loadImageAuto(original)
    } catch {
        console.warn(`[image] 无法解码，改为原图直出：${imagePath}`)
        return { buffer: original, mime }
    }
    if (image.width <= width) return { buffer: original, mime }
    const height = Math.max(1, Math.round((image.height * width) / image.width))
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0, width, height)
    return { buffer: canvas.toBuffer('image/jpeg', { quality: 0.82 }), mime: 'image/jpeg' }
}

/**
 * 封面缺失时的兜底：把横版背景图从中间裁成 3:4。
 * 列表里只有背景图的条目以前会显示破图，现在至少有一张像封面的图。
 */
const cropPosterFromFanart = async (imagePath: string, width: number): Promise<{ buffer: Buffer; mime: string } | null> => {
    const original = await fs.promises.readFile(imagePath)
    let image: CanvasImage
    try {
        image = await loadImageAuto(original)
    } catch {
        return null
    }
    const aspect = 3 / 4
    // 从原图中间取最大的 3:4 区域
    const cropWidth = Math.min(image.width, Math.round(image.height * aspect))
    const cropHeight = Math.round(cropWidth / aspect)
    const sx = Math.max(0, Math.round((image.width - cropWidth) / 2))
    const sy = Math.max(0, Math.round((image.height - cropHeight) / 2))
    // 不传 w 时给裁剪后的自然宽度，别缩到 48px 那种缩略尺寸
    const outWidth = Math.max(48, Math.min(width || Math.min(cropWidth, 1200), cropWidth, 2000))
    const outHeight = Math.max(1, Math.round(outWidth / aspect))
    const canvas = createCanvas(outWidth, outHeight)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, sx, sy, cropWidth, cropHeight, 0, 0, outWidth, outHeight)
    return { buffer: canvas.toBuffer('image/jpeg', { quality: 0.84 }), mime: 'image/jpeg' }
}

export default defineEventHandler(async (event) => {
    try {
        const source = event.context.params.source
        const { key, name, w } = getQuery(event)
        if (typeof key !== 'string' || typeof name !== 'string' || !allowedImageNames.has(name)) {
            return sendNoContent(event, 400)
        }

        if (source !== 'movie' && source !== 'video') return sendNoContent(event, 400)
        // 影片库与视频整理两边的影片都能取图：按 uid 跨库查找，不再区分类型
        const movieInfo = findMovieByRef(key)

        if (!movieInfo || !movieInfo.folder) return sendNoContent(event, 404)

        // 候选包含 poster/fanart 的多种扩展名，以及「与视频同名」的图片
        let imagePath = resolveItemImage(movieInfo, name as ItemImageKind)
        // 没有封面就拿背景图中间裁一张，避免列表出现破图
        let fromFanartPoster = false
        if (!imagePath && name === 'poster') {
            imagePath = resolveItemImage(movieInfo, 'fanart')
            fromFanartPoster = Boolean(imagePath)
        }
        if (!imagePath) return sendNoContent(event, 404)
        // 兜底校验：解析结果必须落在影片目录内
        if (path.dirname(path.resolve(imagePath)) !== path.resolve(movieInfo.folder)) {
            return sendNoContent(event, 404)
        }

        /*
         * thumb=1：列表页只要小图。命中 data/thumbs 缓存直接返回，
         * 没有就现生成一次（poster 240 / fanart 480），避免为了几十像素的卡片拉整张大图。
         */
        if (String(getQuery(event).thumb) === '1' && (name === 'poster' || name === 'fanart')) {
            const thumb = await readThumb(movieInfo, name)
            if (thumb) {
                setHeader(event, 'Content-Type', 'image/jpeg')
                setHeader(event, 'Cache-Control', 'private, max-age=86400')
                return thumb
            }
        }

        /*
         * 不传 w 一律回原图：之前写成 Math.min(2000, Math.max(48, Number(w) || 0))，
         * 没传 w 时会被夹到 48px，裁剪弹窗因此拿到 48×32 的缩略图（糊得没法用）。
         */
        const requested = Number(w) || 0
        const width = requested > 0 ? Math.min(2000, Math.max(48, requested)) : 0
        if (fromFanartPoster) {
            const stat = await fs.promises.stat(imagePath)
            const cacheKey = `${imagePath}:${stat.mtimeMs}:${width}:fanart-poster`
            let buffer = cache.get(cacheKey)
            if (!buffer) {
                const result = await cropPosterFromFanart(imagePath, width)
                // 裁不了（WebP 之类）：退回原图，前端按 contain 显示也不会破
                if (!result) {
                    setHeader(event, 'Content-Type', imageMimeType(imagePath))
                    setHeader(event, 'Cache-Control', 'no-store')
                    return sendStream(event, fs.createReadStream(imagePath))
                }
                buffer = result.buffer
                remember(cacheKey, buffer)
            }
            setHeader(event, 'Content-Type', 'image/jpeg')
            setHeader(event, 'Cache-Control', 'private, max-age=3600')
            return buffer
        }

        if (!width) {
            setHeader(event, 'Content-Type', imageMimeType(imagePath))
            setHeader(event, 'Cache-Control', 'no-store')
            return sendStream(event, fs.createReadStream(imagePath))
        }

        const stat = await fs.promises.stat(imagePath)
        const cacheKey = `${imagePath}:${stat.mtimeMs}:${width}`
        let result = cache.get(cacheKey)
        let mime = imageMimeType(imagePath)
        if (!result) {
            const resized = await resizeToWidth(imagePath, width)
            result = resized.buffer
            mime = resized.mime
            remember(cacheKey, result)
        }

        setHeader(event, 'Content-Type', mime)
        // 同一张图尺寸固定，允许浏览器缓存一小时，滚动列表不必重复请求
        setHeader(event, 'Cache-Control', 'private, max-age=3600')
        return result
    } catch (err) {
        console.error('[image] 处理失败：', err instanceof Error ? err.message : err)
        return sendNoContent(event, 500)
    }
})
