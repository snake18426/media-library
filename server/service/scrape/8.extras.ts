/**
 * 整理步骤 8：剧照与女优头像。
 * - 剧照落到影片目录的 extrafanart/（随影片目录一起搬，删源目录也不会丢）
 * - 女优头像落到 data/actors/，跨影片复用，演员页与详情页共用一个接口
 *
 * 源站图片 URL 后缀是 .jpg，实际返回的常是 RIFF/WebP —— 项目里的 node-canvas
 * 解不了 WebP，所以这里不再重编码，按文件头判断真实格式后原样落盘，浏览器自己会解。
 */
import { existsSync } from 'fs'
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import { dataDir } from '../../db/index.ts'
import { downloadImage } from '../../libs/downloadImage.ts'
import { actorThumbPath, legacyActorThumbPath, ensureActorThumb } from '../thumbs.ts'
import { ensureActors, getActor } from '../../db/actors.ts'
import { extrasFolder } from '../../libs/movieLayout.ts'

/** 头像目录：所有影片共用，文件名由演员名决定 */
export const actorAvatarDir = join(dataDir, 'actors')

/** 文件名安全化：去掉路径分隔符与 Windows 非法字符，并限制长度 */
export const safeName = (name: string): string =>
    name
        .trim()
        .replace(/[\\/:*?"<>|\r\n]/g, '_')
        .replace(/\s+/g, ' ')
        .slice(0, 60)

/** 按文件头判断真实扩展名：图床给的 .jpg 经常是 WebP */
export const imageExtension = (buffer: Buffer): string => {
    if (buffer.length < 12) return '.jpg'
    if (buffer[0] === 0xff && buffer[1] === 0xd8) return '.jpg'
    if (buffer[0] === 0x89 && buffer[1] === 0x50) return '.png'
    if (buffer.subarray(0, 4).toString('ascii') === 'RIFF') return '.webp'
    if (buffer.subarray(0, 3).toString('ascii') === 'GIF') return '.gif'
    return '.jpg'
}

const AVATAR_EXTS = ['.webp', '.jpg', '.png']

/** 头像可能出现的扩展名：.gif 也列上，避免老数据残留成第二个文件 */
const AVATAR_ALL_EXTS = ['.webp', '.jpg', '.jpeg', '.png', '.gif']

/**
 * 清掉某位演员除了 target 之外的头像文件。
 * 换图后扩展名可能变（jpg → webp），旧文件不删的话 findActorAvatar 会按固定顺序先命中旧的，
 * 表现就是「资料补全了但头像还是旧的」。
 */
export const removeOtherActorAvatars = async (name: string, target: string): Promise<void> => {
    const base = join(actorAvatarDir, safeName(name))
    for (const ext of AVATAR_ALL_EXTS) {
        const candidate = base + ext
        if (candidate === target) continue
        await unlink(candidate).catch((): void => undefined)
    }
}

/**
 * 头像按「演员 id + 名字」命名：`data/actors/<id>-<名字>.webp`。
 * 以前只按名字存，同名演员会共用同一张图、互相覆盖，所以 id 是必须的。
 * id 为 0（还没建档）时退回旧的名字格式，保证刮削流程不中断。
 */
export const actorAvatarBase = (id: number, name: string): string =>
    join(actorAvatarDir, id > 0 ? `${id}-${safeName(name)}` : safeName(name))

/** 按 id 找头像：先当前格式，再回退迁移前按名字存的文件 */
export const findActorAvatarById = (id: number, name: string): string | null => {
    if (id > 0) {
        const base = join(actorAvatarDir, `${id}-${safeName(name)}`)
        for (const ext of AVATAR_EXTS) if (existsSync(base + ext)) return base + ext
    }
    return findActorAvatar(name)
}

/** 头像文件路径（旧格式，按名字）：同一演员可能已经存成不同格式，返回第一个存在的 */
export const findActorAvatar = (name: string): string | null => {
    const base = join(actorAvatarDir, safeName(name))
    for (const ext of AVATAR_EXTS) {
        if (existsSync(base + ext)) return base + ext
    }
    return null
}

/** 一次性扫头像目录建立索引，避免演员列表里逐个 existsSync 造成 N+1 磁盘访问 */
export interface ActorAvatarIndex {
    /** 当前格式键：`<id>-<safeName>` → 文件路径 */
    byId: Map<string, string>
    /** 旧格式键：`<safeName>` → 文件路径 */
    byName: Map<string, string>
}

export async function indexActorAvatars(): Promise<ActorAvatarIndex> {
    const byId = new Map<string, string>()
    const byName = new Map<string, string>()
    let entries: string[]
    try {
        entries = await readdir(actorAvatarDir)
    } catch {
        return { byId, byName }
    }
    for (const file of entries) {
        const dot = file.lastIndexOf('.')
        if (dot < 0) continue
        const stem = file.slice(0, dot)
        const full = join(actorAvatarDir, file)
        const match = /^(\d+)-(.+)$/.exec(stem)
        if (match) {
            byId.set(`${match[1]}-${match[2]}`, full)
            if (!byName.has(match[2])) byName.set(match[2], full)
        } else if (!byName.has(stem)) {
            byName.set(stem, full)
        }
    }
    return { byId, byName }
}

/** 在已建好的索引里查头像，命中返回路径，否则 null */
export const findActorAvatarInIndex = (index: ActorAvatarIndex, id: number, name: string): string | null => {
    const safe = safeName(name)
    if (id > 0) {
        const hit = index.byId.get(`${id}-${safe}`)
        if (hit) return hit
    }
    return index.byName.get(safe) || null
}

/**
 * 合并演员时把头像文件改名到目标名下，否则目标按自己的名字找不到图，
 * 头像就「消失」了。返回是否发生了移动。
 */
/** 清掉某张头像原图对应的全部小图（新旧布局、两种扩展名） */
async function removeActorThumbs(from: string): Promise<void> {
    for (const p of [actorThumbPath(from, '.webp'), actorThumbPath(from, '.jpg'), legacyActorThumbPath(from, '.webp'), legacyActorThumbPath(from, '.jpg')]) {
        await unlink(p).catch((): void => undefined)
    }
}

export async function moveActorAvatar(fromName: string, toName: string): Promise<boolean> {
    const from = findActorAvatar(fromName)
    if (!from) return false
    const ext = from.slice(from.lastIndexOf('.'))
    const target = actorAvatarPath(toName, ext)
    if (existsSync(target)) {
        // 目标已有头像：只清掉旧的小图，别覆盖
        await removeActorThumbs(from)
        return false
    }
    await rename(from, target).catch((): void => undefined)
    await removeActorThumbs(from)
    await ensureActorThumb(target)
    return true
}

/** 新头像要落盘的路径（与已有文件区分，避免重复下载） */
export const actorAvatarPath = (name: string, ext = '.jpg'): string => join(actorAvatarDir, `${safeName(name)}${ext}`)

async function saveRemoteImage(url: string, referer: string, outputBase: string): Promise<void> {
    const buffer = await downloadImage(url, referer)
    if (!buffer || !buffer.length) throw new Error('图片为空')
    await writeFile(outputBase + imageExtension(buffer), buffer)
}

/**
 * javrate 的小图（_thumbnail / _s 结尾）换成 _l 就是大图；
 * 返回 null 表示本来就不是小图，无需升级。
 */
const toBigGalleryUrl = (url: string): string | null =>
    /_thumbnail|_s\./i.test(url) ? url.replace(/_thumbnail(?=\.\w+$)/i, '_l').replace(/_s(?=\.\w+$)/i, '_l') : null

export async function ensureExtras(movie: MovieListItem): Promise<void> {
    if (!movie.folder) return
    const gallery = movie.gallery || []
    const actors = movie.actorAvatars || []

    if (gallery.length) {
        const dir = extrasFolder(movie)
        await mkdir(dir, { recursive: true })
        for (let index = 0; index < gallery.length; index++) {
            const prefix = String(index + 1).padStart(2, '0')
            if (AVATAR_EXTS.some((ext) => existsSync(join(dir, prefix + ext)))) continue
            const url = gallery[index]
            const bigUrl = toBigGalleryUrl(url)
            try {
                // 小图先试 _l 大图；站点没有大图（404 之类）再退回页面上的原始地址
                try {
                    await saveRemoteImage(bigUrl || url, movie.sourceUrl || '', join(dir, prefix))
                } catch {
                    if (!bigUrl) throw new Error('图片为空')
                    await saveRemoteImage(url, movie.sourceUrl || '', join(dir, prefix))
                }
            } catch (err) {
                console.warn(`剧照下载失败（${index + 1}/${gallery.length}）：${err instanceof Error ? err.message : err}`)
            }
        }
    }

    if (actors.length) {
        await mkdir(actorAvatarDir, { recursive: true })
        for (const actor of actors) {
            if (!actor.avatarUrl || !actor.name) continue
            if (findActorAvatar(actor.name)) continue
            try {
                // 有档案就按 id 存：同名演员各自一张图
                const actorId = getActor(actor.name)?.id || 0
                await saveRemoteImage(actor.avatarUrl, movie.sourceUrl || '', actorAvatarBase(actorId, actor.name))
                // 大头像存好后立刻做一张 128 宽的小图，列表与胶囊用它
                const saved = findActorAvatarById(actorId, actor.name)
                if (saved) await ensureActorThumb(saved)
            } catch (err) {
                console.warn(`头像下载失败（${actor.name}）：${err instanceof Error ? err.message : err}`)
            }
        }
    }

    // 刮削会带来新演员：头像落了盘就顺手建档，演员页才点得开
    if (actors.length) ensureActors(actors.map((actor) => actor.name).filter(Boolean))

    // 下载完就把内存里的地址清掉，避免落库或再次打包进 NFO
    movie.gallery = undefined
    movie.actorAvatars = undefined
}

/** 详情页用：读影片目录下的剧照文件名（排序稳定，方便按索引取图） */
export async function listGalleryFiles(movie: MovieListItem): Promise<string[]> {
    // 扁平布局下剧照在 extrafanart/<模板名>/，不能直接拼 folder/extrafanart
    const dir = extrasFolder(movie)
    if (!existsSync(dir)) return []
    const files = await readdir(dir)
    return files.filter((name) => /\.(jpe?g|png|webp|gif)$/i.test(name)).sort((a, b) => a.localeCompare(b))
}

/** 读取某张剧照，连同文件名一起返回：调用方用它做缓存 key，避免按 index 缓存导致删图后错位 */
export async function readGalleryFile(movie: MovieListItem, index: number): Promise<{ buffer: Buffer; ext: string; name: string } | null> {
    const files = await listGalleryFiles(movie)
    const target = files[index]
    if (!target) return null
    const buffer = await readFile(join(extrasFolder(movie), target))
    return { buffer, ext: target.slice(target.lastIndexOf('.')).toLowerCase(), name: target }
}
