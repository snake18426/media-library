/** 整理步骤 3-5 的编排：按缺失项补齐图片与 NFO，能复用本地文件就不重新下载。 */
import { existsSync } from 'fs'
import { debug } from '../../utils/logger.ts'
import { access, copyFile, readFile, unlink } from 'fs/promises'
import { join } from 'path'
import { loadImage } from '../../libs/canvas.ts'
import { generateNfoFile } from '../../libs/nfo.ts'
import { parseFilenameVariant, stripMultiPartSuffix } from '../../libs/codeUtils.ts'
import { downloadFanart } from './3.downloadFanart.ts'
import { downloadPoster } from './4.downloadPoster.ts'
import { cropPosterFromFanart } from './5.cropPoster.ts'
import { imageName, nfoName } from '../../libs/movieLayout.ts'

/** 海报可接受的最小尺寸：低于此规格（如 JAVBUS 147×200 缩略图）在大屏上糊成一片 */
const MIN_POSTER_WIDTH = 320
const MIN_POSTER_HEIGHT = 420
/** 竖版海报的宽高比允许区间，横版展开图（≈1.49）会被判为不合格 */
const POSTER_RATIO_RANGE: [number, number] = [0.6, 0.82]

/** 校验下载到的海报：分辨率够大、比例接近竖版 */
export async function isPosterAcceptable(posterPath: string): Promise<boolean> {
    try {
        const img = await loadImage(await readFile(posterPath))
        const ratio = img.width / img.height
        return img.width >= MIN_POSTER_WIDTH && img.height >= MIN_POSTER_HEIGHT && ratio >= POSTER_RATIO_RANGE[0] && ratio <= POSTER_RATIO_RANGE[1]
    } catch (err) {
        console.warn('海报尺寸校验失败：', err instanceof Error ? err.message : err)
        return false
    }
}

const fileExists = async (filePath: string): Promise<boolean> => {
    try {
        await access(filePath)
        return true
    } catch {
        return false
    }
}

/**
 * 把源目录里已有的图片复制到目标目录。
 * 整理到媒体库时源目录往往已经有 fanart.jpg，直接复用比重新下载更快，也不依赖远程地址。
 * @returns 是否完成复制
 */
async function reuseFromSource(movieInfo: MovieListItem, sourceName: string, targetName = sourceName): Promise<boolean> {
    const sourcePath = join(movieInfo.sourceFolder, sourceName)
    const targetPath = join(movieInfo.folder, targetName)
    // 目录相同（原地整理）或源文件不存在时不需要复制
    if (sourcePath === targetPath || !existsSync(sourcePath)) return false
    if (existsSync(targetPath)) return true
    await copyFile(sourcePath, targetPath)
    debug(`复用源目录图片：${sourceName}`)
    return true
}

/**
 * 确保目标目录里有 NFO。
 * 已有 NFO 的影片会被整体搬到媒体库，源目录随后会被删除；
 * 这里优先复制原始 NFO（保留数据源特有的字段），找不到时再按现有信息重新生成。
 */
export async function ensureNfoFile(movieInfo: MovieListItem): Promise<void> {
    const targetNfo = join(movieInfo.folder, nfoName(movieInfo))
    if (existsSync(targetNfo)) return

    // 与扫描阶段的命名规则保持一致：先按去掉分集 / 版本标记的主文件名找，再用原始文件名兜底
    const candidates = [...new Set([stripMultiPartSuffix(parseFilenameVariant(movieInfo.fileName).baseName), movieInfo.fileName])].map((name) =>
        join(movieInfo.sourceFolder, `${name}.nfo`)
    )
    const sourceNfo = candidates.find((candidate) => existsSync(candidate))

    if (!sourceNfo) {
        await generateNfoFile(movieInfo)
        return
    }
    if (sourceNfo !== targetNfo) {
        await copyFile(sourceNfo, targetNfo)
        debug('沿用源目录 NFO')
    }
}

/**
 * 确保背景图存在：已有则跳过，其次复用源目录文件，最后才联网下载。
 */
export async function ensureFanart(movieInfo: MovieListItem): Promise<void> {
    const targetPath = join(movieInfo.folder, imageName(movieInfo, 'fanart'))
    if (await fileExists(targetPath)) return
    if (await reuseFromSource(movieInfo, 'fanart.jpg', imageName(movieInfo, 'fanart'))) return
    await downloadFanart(movieInfo, false)
}

/**
 * 确保封面存在。
 * 顺序：已有 → 复用源目录 → 远程海报（若资料里有地址）→ 从背景图裁剪。
 * 远程海报下载后会校验分辨率与比例：太小的缩略图（JAVBUS 常见的 147×200）
 * 在电视上完全看不清，这时删掉重裁，而不是留一张糊图。
 */
export async function ensurePoster(movieInfo: MovieListItem): Promise<void> {
    const targetPath = join(movieInfo.folder, imageName(movieInfo, 'poster'))
    if (await fileExists(targetPath)) return
    if (await reuseFromSource(movieInfo, 'poster.jpg', imageName(movieInfo, 'poster'))) return

    if (movieInfo.posterUrl) {
        try {
            await downloadPoster(movieInfo, false)
            if (await isPosterAcceptable(targetPath)) return
            // 太小或比例不对：删掉，改从背景图裁
            await unlink(targetPath).catch(() => {})
            debug('下载的海报分辨率或比例不合适，改为从背景图裁剪')
        } catch (err) {
            // 远程海报失败不应中断整理，继续尝试用背景图裁剪
            console.warn(`海报下载失败，改用裁剪：${err instanceof Error ? err.message : err}`)
        }
    }
    await cropPosterFromFanart(movieInfo)
}
