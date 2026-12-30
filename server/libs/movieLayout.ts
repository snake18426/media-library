/**
 * 整理时的输出布局：一个开关决定「每部片一个子目录」还是「全部平铺在库目录里」。
 *
 * 开着（默认，历史行为）
 *   库/模板名/番号.mp4 · 番号.nfo · fanart.jpg · poster.jpg · extrafanart/01.jpg
 * 关掉
 *   库/模板名.mp4 · 模板名.nfo · 模板名-fanart.jpg · 模板名-poster.jpg · extrafanart/模板名/01.jpg
 *
 * 这里只做「算名字」和「判断用哪种布局」，不碰文件系统；
 * 写盘 / 移动分别在 2.createNfo、3~5 的图片步骤、6.moveVideo、8.extras 里做。
 */
import { join, extname, basename } from 'path'
import { existsSync } from 'fs'
import { globalState } from './globalState.ts'

/** 只取需要的字段：扫描阶段的条目还没补全，也能算出名字 */
export interface LayoutMovie {
    folder?: string
    sourceFolder?: string
    filePath?: string
    fileName?: string
    code?: string
    uid?: number
    title?: string
    actors?: string[]
    releaseDate?: string
    /** 本次整理定下的文件名主干（扁平模式下由 freeBase 定，避免重名互相覆盖） */
    fileBase?: string
    /** 影片实际落盘的布局：扫描时按「是否在库根目录」记下，已入库影片以它为准 */
    inSubfolder?: boolean
}

/** 子目录模式：每部片一个目录（默认） */
export const useSubfolder = (): boolean => globalState.scrapeSettings.subfolderPerMovie !== false

/**
 * 模板名：与目录名同一套清洗规则。
 * 非法字符、连续空格、超长截断、尾随空格与点都在这里收口——Windows 对尾随空格的路径很挑。
 */
export function templateName(movie: LayoutMovie): string {
    const actorName = movie.actors?.length ? movie.actors[0].replace(/\./, ' ').replace(/\r?\n/g, '').trim() : '未知'
    let name = globalState.scrapeSettings.folderNameTemplate
    // 同时兼容旧版中文占位符，避免已有配置失效
    name = name.replaceAll('$code', movie.code || '').replaceAll('$识别码', movie.code || '')
    name = name.replaceAll('$title', movie.title || '').replaceAll('$标题', movie.title || '')
    name = name.replaceAll('$year', movie.releaseDate || '').replaceAll('$年代', movie.releaseDate || '')
    name = name.replaceAll('$actor', actorName !== '未知' ? actorName : '').replaceAll('$演员', actorName !== '未知' ? actorName : '')
    name = name.replace(/[\\/:*?"<>|\r\n]+/g, '').replace(/\s+/g, ' ').trim()
    if (name.length > 50) name = name.substring(0, 50)
    return name.replace(/[\s.]+$/, '')
}

/** 扁平模式的文件名前缀：整理时定过一次就记在 movie.fileBase 上，后续步骤一律用它 */
export const flatBase = (movie: LayoutMovie): string => movie.fileBase || templateName(movie)

/** 视频文件名主干：子目录模式用番号（目录已经承担了「片名」的职责） */
export function fileBase(movie: LayoutMovie): string {
    if (useSubfolder()) return movie.code || templateName(movie)
    return flatBase(movie) || movie.code || ''
}

/** 影片文件应落的目录 */
export function layoutFolder(movie: LayoutMovie, targetFolder: string): string {
    return useSubfolder() ? join(targetFolder, templateName(movie)) : targetFolder
}

/** NFO 文件名 */
export function nfoName(movie: LayoutMovie): string {
    return useSubfolder() ? `${movie.code || templateName(movie)}.nfo` : `${flatBase(movie)}.nfo`
}

/** 图片文件名：子目录模式是公用的 fanart.jpg / poster.jpg，扁平模式带上前缀 */
export function imageName(movie: LayoutMovie, kind: 'poster' | 'fanart'): string {
    return useSubfolder() ? `${kind}.jpg` : `${flatBase(movie)}-${kind}.jpg`
}

/**
 * 已入库影片「手动换图」时的文件名：按影片自身的布局，而不是当前的全局设置。
 *
 * 与 imageName 的区别和原因：
 * - imageName 服务于刮削整理，那时影片正要按「当前设置」落盘，用 useSubfolder() 是对的。
 * - 本函数服务于已落盘影片的封面/背景替换。影片早已按 inSubfolder 定好布局，若改用
 *   当前设置，用户中途切了「每部片一个子目录」开关，新图就会写到和视频不一致的命名，
 *   读取端（imageCandidates 按 filePath 推导）找不到，界面还是旧图。
 * - 扁平前缀直接取视频文件名（去扩展名），与 itemImage.imageCandidates 的 baseNameOf
 *   完全同源。不用 templateName：改过片名/演员后模板名会漂移，磁盘上的视频名没变，
 *   用模板名算出的前缀会写到不存在的文件名下。
 */
export function savedImageName(movie: LayoutMovie, kind: 'poster' | 'fanart'): string {
    if (movie.inSubfolder !== false) return `${kind}.jpg`
    const source = movie.filePath || movie.fileName || ''
    const base = source ? basename(source, extname(source)) : templateName(movie)
    return `${base}-${kind}.jpg`
}

/** 视频文件名：分集从 1 开始编号，0 表示单文件 */
export function videoName(movie: LayoutMovie, ext: string, part = 0): string {
    const base = fileBase(movie)
    return part > 0 ? `${base}-cd${part}${ext}` : `${base}${ext}`
}

/** 剧照目录：扁平模式下每部片各占一个子目录，否则整个库的剧照会混在一起 */
export function extrasFolder(movie: LayoutMovie, folder = movie.folder || ''): string {
    return useSubfolder() ? join(folder, 'extrafanart') : join(folder, 'extrafanart', flatBase(movie))
}

/**
 * 扁平模式下定一个没被占用的前缀：模板里没有 $code 时，两部片可能算出同一个名字，
 * 视频 / NFO / 图片会互相覆盖。
 *
 * 判断「被占」= 库目录里已经有同名 NFO 或视频，且不是这部片自己的文件。
 * 冲突时先加番号，番号也没有（无码片没识别码）就加 uid —— 都保证每次跑出同一个结果，
 * 不要用随机数或时间戳，否则重新整理一次名字就变了。
 */
export function freeBase(movie: LayoutMovie, targetFolder: string): string {
    const base = templateName(movie) || movie.code || `未命名-${movie.uid || 0}`
    if (useSubfolder()) return base

    const ext = extname(movie.filePath || movie.fileName || '') || '.mp4'
    const own = (candidate: string): boolean => Boolean(movie.filePath) && candidate.toLowerCase() === String(movie.filePath).toLowerCase()
    const taken = (name: string): boolean => {
        const video = join(targetFolder, `${name}${ext}`)
        if (own(video)) return false
        return existsSync(join(targetFolder, `${name}.nfo`)) || existsSync(video)
    }

    if (!taken(base)) return base
    const withCode = movie.code ? `${base} (${movie.code})` : ''
    if (withCode && !taken(withCode)) return withCode
    const withId = `${base} (${movie.uid || 0})`
    return taken(withId) ? `${withId} ${Date.now()}` : withId
}
