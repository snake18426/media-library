/**
 * 列表缩略图：poster / fanart 各生成一张小图，列表页只拉小图。
 *
 * 编码：Bun 下优先用内置 Bun.Image 输出 WebP（比 JPEG 再小 ~27%）；
 * Node（开发环境）或 Bun.Image 调用失败时回退 node-canvas 的 JPEG——
 * node-canvas 没编 webp 编码器，toBuffer('image/webp') 返回空。
 */
import { existsSync } from 'fs'
import { mkdir, readFile, stat, unlink, writeFile } from 'fs/promises'
import { basename, join } from 'path'
import { dataDir } from '../db/index.ts'
import { createCanvas, loadImage } from '../libs/canvas.ts'
import { resolveItemImage } from '../libs/itemImage.ts'

export type ThumbKind = 'poster' | 'fanart'

/** 列表卡片用 240，横版背景用 480（详情页/历史缩略图仍走各自的接口） */
export const THUMB_WIDTH: Record<ThumbKind, number> = { poster: 240, fanart: 480 }

/**
 * 派生缓存统一归到 data/thumbs/：
 *  - movie/  影片海报/背景小图（原图在影片目录）
 *  - actor/  演员头像小图（原图在 data/actors/）
 *  - frame/  播放进度抽帧（由 frame 接口使用）
 */
const thumbsRoot = join(dataDir, 'thumbs')
const thumbDir = join(thumbsRoot, 'movie')
export const actorThumbDir = join(thumbsRoot, 'actor')
export const frameDir = join(thumbsRoot, 'frame')
/** 两种格式都可能存在（换过运行时），读取时都要找 */
const EXTS = ['.webp', '.jpg'] as const

const thumbFile = (id: string, kind: ThumbKind, ext: string): string => join(thumbDir, `${id}-${kind}${ext}`)

/** 生成中的任务去重：列表一屏会同时请求同一张图，重复生成纯属浪费 */
const inflight = new Map<string, Promise<Buffer | null>>()

interface BunImageCtor {
    new (data: Uint8Array): {
        resize: (width: number, height?: number) => { webp: (options?: { quality?: number }) => { toBuffer: () => Promise<Uint8Array> } }
    }
}

const bunImage = (globalThis as unknown as { Bun?: { Image?: BunImageCtor } }).Bun?.Image

/** Bun 运行时才有；输出必须是真 WebP（RIFF....WEBP），否则视为失败 */
async function encodeWithBun(original: Buffer, width: number): Promise<Buffer | null> {
    if (!bunImage) return null
    try {
        const out = await new bunImage(original).resize(width).webp({ quality: 78 }).toBuffer()
        const buffer = Buffer.from(out)
        const riff = buffer.subarray(0, 4).toString('ascii')
        const webp = buffer.subarray(8, 12).toString('ascii')
        return riff === 'RIFF' && webp === 'WEBP' ? buffer : null
    } catch {
        return null
    }
}

async function build(sourcePath: string, id: string, kind: ThumbKind, width: number): Promise<Buffer | null> {
    const original = await readFile(sourcePath)
    let buffer: Buffer | null = await encodeWithBun(original, width)
    let ext = '.webp'

    if (!buffer) {
        try {
            const image = await loadImage(original)
            const outWidth = Math.min(width, image.width)
            const outHeight = Math.max(1, Math.round((image.height * outWidth) / image.width))
            const canvas = createCanvas(outWidth, outHeight)
            canvas.getContext('2d').drawImage(image, 0, 0, outWidth, outHeight)
            buffer = canvas.toBuffer('image/jpeg', { quality: 0.78 })
            ext = '.jpg'
        } catch (err) {
            console.warn(`缩略图生成失败：${err instanceof Error ? err.message : err}`)
            return null
        }
    }

    await mkdir(thumbDir, { recursive: true })
    await writeFile(thumbFile(id, kind, ext), buffer)
    // 换格式后清掉另一种扩展名的旧文件，避免读到过期内容
    for (const other of EXTS) {
        if (other === ext) continue
        await unlink(thumbFile(id, kind, other)).catch((): void => undefined)
    }
    return buffer
}

/**
 * 取缩略图；没有就现生成一次。
 * 源图比缩略图新（重新刮削 / 重新裁剪过封面）时自动重建。
 */
export async function readThumb(movie: MovieListItem, kind: ThumbKind): Promise<Buffer | null> {
    const sourcePath = resolveItemImage(movie, kind)
    if (!sourcePath) return null

    const sourceStat = await stat(sourcePath).catch((): null => null)
    if (!sourceStat) return null

    for (const ext of EXTS) {
        // 新布局 thumbs/movie；迁移前兜底旧的平铺 thumbs/
        const candidates = [thumbFile(movie.id, kind, ext), join(thumbsRoot, `${movie.id}-${kind}${ext}`)]
        for (const file of candidates) {
            if (!existsSync(file)) continue
            const thumbStat = await stat(file).catch((): null => null)
            if (thumbStat && thumbStat.size > 0 && thumbStat.mtimeMs >= sourceStat.mtimeMs) {
                return readFile(file)
            }
        }
    }

    const key = `${movie.id}:${kind}`
    const running = inflight.get(key)
    if (running) return running

    const task = build(sourcePath, movie.id, kind, THUMB_WIDTH[kind]).finally(() => inflight.delete(key))
    inflight.set(key, task)
    return task
}

/** 扫描入库 / 重新生成封面后预热，避免用户第一次翻到这一页才现生成 */
export async function warmThumbs(movies: MovieListItem[]): Promise<void> {
    for (const movie of movies) {
        await readThumb(movie, 'poster')
        await readThumb(movie, 'fanart')
    }
}

/** 演员头像小图宽度：列表卡片封面用到 180，小图按这个宽度生成避免被拉伸模糊 */
export const ACTOR_THUMB_WIDTH = 180

/** 演员头像小图：头像页和详情页胶囊只用到几十像素，统一放 thumbs/actor/ */
export const actorThumbPath = (avatarPath: string, ext = '.jpg'): string => {
    const base = basename(avatarPath).replace(/\.(jpe?g|png|webp|gif)$/i, `_sm${ext}`)
    return join(actorThumbDir, base)
}

/** 旧布局：小图和原图混在 data/actors/；迁移前读取兜底用，不再写入 */
export const legacyActorThumbPath = (avatarPath: string, ext = '.jpg'): string =>
    avatarPath.replace(/\.(jpe?g|png|webp|gif)$/i, `_sm${ext}`)

/**
 * 头像小图：和列表缩略图走同一条编码路径 ——
 * Bun 下用 Bun.Image 输出 WebP，Node 下回退 canvas JPEG。
 */
export async function ensureActorThumb(avatarPath: string): Promise<void> {
    if (!avatarPath) return
    const candidates = [actorThumbPath(avatarPath, '.webp'), actorThumbPath(avatarPath, '.jpg')]

    for (const file of candidates) {
        if (!existsSync(file)) continue
        const [sourceStat, thumbStat] = await Promise.all([stat(avatarPath), stat(file)])
        if (thumbStat.mtimeMs >= sourceStat.mtimeMs && thumbStat.size > 0) return
    }

    const original = await readFile(avatarPath).catch((): null => null)
    if (!original) return

    let buffer = await encodeWithBun(original, ACTOR_THUMB_WIDTH)
    let ext = '.webp'
    if (!buffer) {
        const image = await loadImage(original).catch((): null => null)
        if (!image) return
        const width = Math.min(ACTOR_THUMB_WIDTH, image.width)
        const height = Math.max(1, Math.round((image.height * width) / image.width))
        const canvas = createCanvas(width, height)
        canvas.getContext('2d').drawImage(image, 0, 0, width, height)
        buffer = canvas.toBuffer('image/jpeg', { quality: 0.8 })
        ext = '.jpg'
    }

    await mkdir(actorThumbDir, { recursive: true })
    await writeFile(actorThumbPath(avatarPath, ext), buffer).catch((): void => undefined)
    // 换过运行时后清掉另一种扩展名
    const stale = candidates.find((file) => !file.endsWith(ext))
    if (stale) await unlink(stale).catch((): void => undefined)
}
