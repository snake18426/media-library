/** 条目图片解析：poster / fanart 支持多种文件名，包括与视频同名的图片。 */
import fs from 'fs'
import path from 'path'

export type ItemImageKind = 'poster' | 'fanart'

/** 支持的图片扩展名，按优先级排列 */
const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp']

/** 只取需要的字段，扫描阶段的 MovieListItem 还没填全也能用 */
interface ImageTarget {
    folder?: string
    sourceFolder?: string
    filePath?: string
    fileName?: string
}

const folderOf = (movie: ImageTarget): string => movie.folder || movie.sourceFolder || ''

/** 视频文件名（去扩展名）：ABC-123.mp4 → ABC-123 */
const baseNameOf = (movie: ImageTarget): string => {
    const source = movie.filePath || movie.fileName || ''
    return source ? path.basename(source, path.extname(source)) : ''
}

/**
 * 候选文件，按优先级：
 * - poster：poster.* → <视频名>-poster.*
 * - fanart：fanart.* → <视频名>-fanart.* → <视频名>.*（「同名图片当背景图」走这条）
 * 同名图片只拿来当背景，不参与封面，避免横版图被裁成竖版海报。
 */
export function imageCandidates(movie: ImageTarget, kind: ItemImageKind): string[] {
    const folder = folderOf(movie)
    if (!folder) return []
    const base = baseNameOf(movie)
    const names = kind === 'poster' ? ['poster', base && `${base}-poster`] : ['fanart', base && `${base}-fanart`, base]

    const candidates: string[] = []
    for (const name of names) {
        if (!name) continue
        for (const ext of IMAGE_EXTS) candidates.push(path.join(folder, `${name}${ext}`))
    }
    return candidates
}

/**
 * 异步版：扫描时每部片要探 8 个图片路径，走同步 stat 在 SMB 网络上能把事件循环卡住十几秒。
 */
export async function resolveItemImageAsync(movie: ImageTarget, kind: ItemImageKind): Promise<string | null> {
    for (const candidate of imageCandidates(movie, kind)) {
        try {
            const stat = await fs.promises.stat(candidate)
            if (stat.isFile()) return candidate
        } catch {
            // 不存在 / 无权限，继续看下一个
        }
    }
    return null
}

/** 返回第一张实际存在的图片路径（同步版，单次调用用它没问题；批量扫描请用 Async 版） */
export function resolveItemImage(movie: ImageTarget, kind: ItemImageKind): string | null {
    for (const candidate of imageCandidates(movie, kind)) {
        try {
            if (fs.statSync(candidate).isFile()) return candidate
        } catch {
            // 不存在 / 无权限，继续看下一个
        }
    }
    return null
}

/**
 * 按文件头给 Content-Type。
 *
 * 不能只看扩展名：数据源经常把 WebP 直接存成 fanart.jpg，
 * 一旦按 jpg 返回，浏览器虽然能猜、node-canvas 却会直接抛 Unsupported image type（接口 500）。
 */
export function sniffImageMime(buffer: Buffer): string {
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
    if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png'
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
    if (buffer.length >= 6 && buffer.toString('ascii', 0, 3) === 'GIF') return 'image/gif'
    if (buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d) return 'image/bmp'
    return ''
}

/** 读取文件头判断真实类型，读不到就退回扩展名 */
export function imageMimeType(filePath: string): string {
    try {
        const head = Buffer.alloc(16)
        const fd = fs.openSync(filePath, 'r')
        try {
            fs.readSync(fd, head, 0, 16, 0)
        } finally {
            fs.closeSync(fd)
        }
        const sniffed = sniffImageMime(head)
        if (sniffed) return sniffed
    } catch {
        // 文件读不到就按扩展名猜
    }
    const ext = path.extname(filePath).toLowerCase()
    if (ext === '.png') return 'image/png'
    if (ext === '.webp') return 'image/webp'
    if (ext === '.gif') return 'image/gif'
    return 'image/jpeg'
}
