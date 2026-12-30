/** 扫描流程：递归遍历目录，指纹一致的文件直接复用，其余解析后推送进度。 */
import path from 'path'
import { debug } from '../../utils/logger.ts'
import fs from 'fs/promises'
import { wsMessages, sendToClients } from '../../libs/sendToClients.ts'
import { walkVideoFiles } from '../scan/walkVideos.ts'
import { filterVideoFiles } from '../scan/filterVideos.ts'
import { resolveItemImageAsync } from '../../libs/itemImage.ts'

const isUnder = (root: string, target: string): boolean => {
    const normalize = (value: string): string => path.resolve(value).replace(/\\/g, '/').toLowerCase()
    const base = normalize(root)
    const full = normalize(target)
    return full === base || full.startsWith(`${base}/`)
}

/** 未变化文件复用时刷新图片存在性：用户可能只补了 poster / fanart，视频本身没动 */
async function refreshFlags(movie: MovieListItem): Promise<MovieListItem> {
    // 支持与视频同名的图片，也支持 poster/fanart 的多种扩展名
    const poster = Boolean(await resolveItemImageAsync(movie, 'poster'))
    const fanart = Boolean(await resolveItemImageAsync(movie, 'fanart'))
    movie.hasPoster = poster
    movie.hasFanart = fanart
    movie.hasImages = poster && fanart
    movie.organized = movie.hasImages && movie.hasMetadata
    return movie
}

/**
 * 扫描视频文件。
 * @param scanPath 扫描根目录
 * @param results 输出列表
 * @param filterOptions 过滤选项
 * @param updateProgress 进度回调
 * @param cache 增量缓存：filePath → 已入库条目（大小 + mtime 一致就跳过解析）
 */
export async function scanVideoFiles(
    scanPath: string,
    results: MovieListItem[],
    filterOptions: ScanOptions,
    updateProgress: ProgressUpdater = () => {},
    cache?: Map<string, MovieListItem>,
    libraryId?: number
): Promise<void> {
    debug('扫描视频文件 开始...')
    const rootDir = path.resolve(scanPath)
    const filterTask: [string, string][] = []
    await walkVideoFiles(rootDir, filterTask)
    updateProgress('遍历文件', 8)

    const total = filterTask.length
    let processed = 0
    let reused = 0

    for (const [folder, fileName] of filterTask) {
        if (!folder || !fileName) continue
        const filePath = path.join(folder, fileName)

        let fileStat: { size: number; mtimeMs: number }
        try {
            fileStat = await fs.stat(filePath)
        } catch {
            // 文件刚被删 / 无权限：跳过，不计入结果，下次扫描会自然清掉
            processed += 1
            continue
        }

        const cached = cache?.get(filePath)
        if (cached && cached.fingerprint === `${fileStat.size}-${Math.floor(fileStat.mtimeMs)}` && isUnder(rootDir, filePath)) {
            results.push(await refreshFlags(cached))
            reused += 1
        } else {
            const movieInfo = await filterVideoFiles(rootDir, folder, fileName, filterOptions, fileStat, libraryId)
            if (movieInfo) {
                results.push(movieInfo)
                sendToClients(wsMessages.scanning, movieInfo)
            }
        }

        processed += 1
        if (total) updateProgress('解析视频', Math.min(95, 8 + Math.round((processed / total) * 87)))
    }
    debug(`扫描视频文件 结束，共 ${results.length} 个（复用 ${reused}）`)
    updateProgress('扫描完成', 100)
}
