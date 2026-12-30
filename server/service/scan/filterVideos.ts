/** 扫描过滤：解析文件名 / NFO，判断是否满足整理条件。 */
import fs from 'fs'
import { logTask } from '../taskContext.ts'
import { allocateUid } from '../../db/items.ts'
import { join, parse } from 'path'
import { stat } from 'fs/promises'
import { isUncensored, parseCode, parseFilenameVariant } from '../../libs/codeUtils.ts'
import { parseNfoFile } from '../../libs/nfo.ts'
import Movie from '../../libs/MovieInfo.ts'
import { resolveItemImage } from '../../libs/itemImage.ts'

/**
 * 过滤视频文件
 * @param {String} 扫描路径
 * @param {String} 原始文件夹
 * @param {String} 原始文件名
 * @param {Object} 选项
 * @returns {Promise<影片信息类>||null}
 */

export async function filterVideoFiles(
    scanPath: string,
    sourceFolder: string,
    sourceFileName: string,
    options: ScanOptions,
    knownStat?: { size: number; mtimeMs: number },
    libraryId?: number
): Promise<MovieListItem | null | undefined> {
    if (!sourceFileName) {
        return null
    }
    const fileNameInfo = parse(sourceFileName)
    // 先剥离 -U / -C 版本标记，剩下的才是真正的番号主体
    const variant = parseFilenameVariant(fileNameInfo.name)

    /*
     * NFO 匹配：分集视频要退回主文件名。
     * ABC-123-cd2.mp4 对应 ABC-123.nfo，而不是 ABC-123-cd2.nfo；
     * 同时保留原文件名作为兜底，兼容历史上按分集名命名的 NFO。
     */
    const primaryName = variant.baseName
    const nfoCandidates = [...new Set([primaryName, fileNameInfo.name])].map((name) => join(sourceFolder, `${name}.nfo`))
    // 逐个异步探：网络盘上 existsSync 一次几十毫秒，成百上千次会把事件循环整段堵死
    let nfoPath = ''
    for (const candidate of nfoCandidates) {
        try {
            await fs.promises.access(candidate)
            nfoPath = candidate
            break
        } catch {
            // 不存在就试下一个
        }
    }

    let movieInfo: MovieListItem
    if (nfoPath) {
        /*
         * 单个坏 NFO 不该毁掉整次扫描：解析失败就当没有元数据继续入库，
         * 后面刮削会重新抓一遍。以前这里直接抛，整库扫到一半就停。
         */
        let parsed: MovieInfo | null = null
        try {
            parsed = await parseNfoFile(nfoPath)
        } catch (err) {
            // 单个坏 NFO 记进任务日志，用户点开就能看到是哪份、什么错
            logTask('warn', '扫描', `NFO 解析失败，按无元数据处理：${nfoPath}（${err instanceof Error ? err.message : err}）`)
        }
        if (parsed) {
            movieInfo = parsed
            movieInfo.hasMetadata = true
        } else {
            movieInfo = new Movie()
            movieInfo.hasMetadata = false
        }
    } else {
        movieInfo = new Movie()
        movieInfo.hasMetadata = false
    }
    movieInfo.sourceFolder = sourceFolder
    movieInfo.sourceFileName = sourceFileName
    movieInfo.filePath = join(sourceFolder, sourceFileName)
    // md5 已移除：同一库里路径决定 uid，uid 是这部影片的身份
    movieInfo.uid = allocateUid(movieInfo.filePath, libraryId, scanPath)
    movieInfo.id = String(movieInfo.uid)
    movieInfo.inSubfolder = scanPath !== sourceFolder

    movieInfo.folder = movieInfo.sourceFolder

    movieInfo.fileName = fileNameInfo.name
    movieInfo.extension = fileNameInfo.ext
    movieInfo.code = parseCode(variant.baseName)
    movieInfo.uncensored = isUncensored(movieInfo.code, options.uncensoredCodePatterns)
    movieInfo.aiUncensored = variant.aiUncensored
    movieInfo.chineseSubtitle = variant.chineseSubtitle

    // 判断是多文件
    if (
        movieInfo.fileName.toLowerCase().endsWith('-cd2') ||
        movieInfo.fileName.toLowerCase().endsWith('-cd3') ||
        movieInfo.fileName.toLowerCase().endsWith('-cd4') ||
        movieInfo.fileName.toLowerCase().endsWith('-cd5') ||
        movieInfo.fileName.toLowerCase().endsWith('-b') ||
        movieInfo.fileName.toLowerCase().endsWith('_b') ||
        movieInfo.fileName.toLowerCase().endsWith('_2') ||
        movieInfo.fileName.toLowerCase().endsWith('_3') ||
        movieInfo.fileName.toLowerCase().endsWith('_4') ||
        movieInfo.fileName.toLowerCase().endsWith('_5') ||
        movieInfo.fileName.toLowerCase().endsWith('-2') ||
        movieInfo.fileName.toLowerCase().endsWith('-3') ||
        movieInfo.fileName.toLowerCase().endsWith('-4') ||
        movieInfo.fileName.toLowerCase().endsWith('-5')
    ) {
        return null
    }

    movieInfo.multiPart =
        movieInfo.fileName.endsWith('-1') ||
        movieInfo.fileName.endsWith('_1') ||
        movieInfo.fileName.toLowerCase().endsWith('-a') ||
        movieInfo.fileName.toLowerCase().endsWith('_a') ||
        movieInfo.fileName.toLowerCase().endsWith('-cd1') ||
        movieInfo.fileName.toLowerCase().endsWith('_cd1')

    // 两张图分别记录：只有背景图时列表仍要显示背景图，不能因为缺封面就两张都不显示
    // 支持多种扩展名，也支持与视频同名的图片当背景图
    movieInfo.hasPoster = Boolean(resolveItemImage(movieInfo, 'poster'))
    movieInfo.hasFanart = Boolean(resolveItemImage(movieInfo, 'fanart'))
    movieInfo.hasImages = movieInfo.hasPoster && movieInfo.hasFanart
    movieInfo.organized = movieInfo.hasImages && movieInfo.hasMetadata

    /* 判断图片和元数据文件是否存在 */
    if (options.skipVideosWithNfo) {
        if (movieInfo.hasMetadata) {
            if (options.includeIncompleteImages) {
                if (movieInfo.hasImages) {
                    return
                }
            } else {
                return
            }
        }
    }

    // 判断文件大小必须大于=xxxMB
    const fileStat = knownStat ?? (await stat(movieInfo.filePath))
    movieInfo.fileSize = fileStat.size
    // 增量扫描指纹：大小 + 修改时间，任一变化都要重新解析
    movieInfo.fingerprint = `${fileStat.size}-${Math.floor(fileStat.mtimeMs)}`
    if (movieInfo.fileSize < options.minVideoSizeMB * 1024 * 1024) {
        return
    }
    return movieInfo
}
