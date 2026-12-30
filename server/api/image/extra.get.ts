/** 剧照图片：/api/image/extra?key=<影片id>&i=<序号>&w=<宽度>。JPEG/PNG 可按需缩放，WebP 直接回原图。 */
import { findMovieByRef } from '../../libs/findMovie.ts'
import { readGalleryFile } from '../../service/scrape/8.extras.ts'
import { createCanvas, loadImage } from '../../libs/canvas.ts'

const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }

const cache = new Map<string, Buffer>()
const CACHE_LIMIT = 120

const remember = (key: string, buffer: Buffer): void => {
    cache.set(key, buffer)
    if (cache.size > CACHE_LIMIT) {
        const oldest = cache.keys().next().value
        if (oldest) cache.delete(oldest)
    }
}

export default defineEventHandler(async (event) => {
    const query = getQuery(event)
    const key = String(query.key || '')
    const index = Number(query.i) || 0
    const width = Math.min(1600, Math.max(0, Number(query.w) || 0))
    if (!key) return sendNoContent(event, 400)

    const movie = findMovieByRef(key)
    if (!movie?.folder) return sendNoContent(event, 404)

    const file = await readGalleryFile(movie, index)
    if (!file) return sendNoContent(event, 404)

    const mime = MIME[file.ext] || 'image/jpeg'
    // URL 只带序号，删图后序号会前移：浏览器按 URL 缓存会显示已删的旧图，交给前端版本号控制
    setHeader(event, 'Cache-Control', 'no-cache')

    // WebP/GIF 交给浏览器解：canvas 这版编解码器解不了，硬转只会失败
    if (!width || file.ext === '.webp' || file.ext === '.gif') {
        setHeader(event, 'Content-Type', mime)
        return file.buffer
    }

    // 用文件名而非序号做 key：删掉一张后后面的图前移，按 index 缓存会命中已删图的旧字节
    const cacheKey = `${movie.folder}:${file.name}:${width}`
    const hit = cache.get(cacheKey)
    if (hit) {
        setHeader(event, 'Content-Type', 'image/jpeg')
        return hit
    }

    const image = await loadImage(file.buffer)
    if (image.width <= width) {
        remember(cacheKey, file.buffer)
        setHeader(event, 'Content-Type', mime)
        return file.buffer
    }
    const height = Math.max(1, Math.round((image.height * width) / image.width))
    const canvas = createCanvas(width, height)
    canvas.getContext('2d').drawImage(image, 0, 0, width, height)
    const buffer = canvas.toBuffer('image/jpeg', { quality: 0.82 })
    remember(cacheKey, buffer)
    setHeader(event, 'Content-Type', 'image/jpeg')
    return buffer
})
