/** 扫描任务：解析库目录 → 按库类型分桶入库 → 更新内存列表。 */
import path from 'path'
import { debug } from '../../utils/logger.ts'
import { logTask } from '../taskContext.ts'
import type { Library } from '../../../types.ts'
import { globalState } from '../../libs/globalState.ts'
import { persistLibraryMovies } from '../../db/items.ts'
import { ensureActors } from '../../db/actors.ts'
import { getLibrary, listLibraries } from '../../db/libraries.ts'
import { scanVideoFiles } from '../scan/scanVideos.ts'
import { probePendingMedia } from '../probe/mediaProbe.ts'
import { warmThumbs } from '../thumbs.ts'
import type { TaskExecutor } from './index.ts'

export interface ScanJobParams {
    libraryId: number
    folder: string
    /** 可选扫描门槛：整理页发起扫描时带过来，缺省用库扫描的默认值 */
    options?: Partial<ScanOptions>
}

/** 内存里哪些条目属于本次扫描的库 */
const belongsToLibrary = (movie: MovieListItem, libraryId: number): boolean => movie.libraryId === libraryId

/** 单个库的扫描逻辑；progressBase / progressSpan 供多库连续扫描时映射总进度 */
async function scanLibrary(
    params: ScanJobParams,
    updateProgress: ProgressUpdater,
    progressBase = 0,
    progressSpan = 100
): Promise<number> {
    const list: MovieListItem[] = []
    // 增量缓存：按绝对路径索引已入库条目，指纹一致就复用
    const cache = new Map<string, MovieListItem>()
    for (const movie of globalState.movies) {
        if (movie.filePath) cache.set(path.resolve(movie.filePath), movie)
    }

    /*
     * 扫描参数：库扫描默认「不看 NFO、只收图片齐全的、100MB 以上」；
     * 整理页发起扫描时可以带 options（自定义门槛），带了就用它。
     */
    const scanOptions: ScanOptions = {
        skipVideosWithNfo: params.options?.skipVideosWithNfo ?? false,
        includeIncompleteImages: params.options?.includeIncompleteImages ?? false,
        minVideoSizeMB: params.options?.minVideoSizeMB ?? 100,
        uncensoredCodePatterns: globalState.uncensoredCodePatterns
    }
    const mapped: ProgressUpdater = (stage, progress) => {
        // 子扫描的 0-100 映射到当前库在总进度里的区间
        updateProgress(stage, Math.min(100, progressBase + Math.round(((progress || 0) / 100) * progressSpan)))
    }
    logTask('info', '扫描', `开始扫描：${params.folder}`)
    await scanVideoFiles(params.folder, list, scanOptions, mapped, cache, params.libraryId)
    logTask('info', '扫描', `扫描结束：${list.length} 个视频进入库「${params.libraryId}」`)

    // 一个库就是一批影片：不再分桶，有码无码由每部片自己的 uncensored 决定（列表里混着显示）
    let uncensoredCount = 0
    for (const movie of list) {
        movie.libraryId = params.libraryId
        if (movie.uncensored) uncensoredCount += 1
    }

    logTask('info', '入库', `${list.length} 部（其中无码 ${uncensoredCount}）`)

    persistLibraryMovies(params.libraryId, list)
    ensureActors(list.flatMap((item) => item.actors || []))

    globalState.movies = [...globalState.movies.filter((movie) => !belongsToLibrary(movie, params.libraryId)), ...list]

    // 入库时顺手探测每个分集的容器 / 编码 / 分辨率：放到后台跑，别让首次扫描被 ffprobe 拖成几分钟。
    // 已探测过（签名一致）的条目会被跳过，所以只有新片或换过文件的会真正调用 ffprobe。
    // 列表缩略图：先给新入库的前 200 部预热，剩下的翻到哪页再生哪页
    void warmThumbs(list.slice(0, 200)).catch(() => {
        // 预热失败不影响扫描，列表访问时会按需生成
    })

    void probePendingMedia(80, 2).catch(() => {
        // 探测失败不影响扫描结果，统计页与详情页会显示未识别
    })
    return list.length
}

export function createScanJob(params: ScanJobParams): TaskExecutor {
    return async (_task, updateProgress) => {
        await scanLibrary(params, updateProgress)
    }
}

/** 定时扫描：按顺序扫多个库，把各自的 0-100 映射到总进度 */
export function createScanAllJob(params: { libraryIds: number[] }): TaskExecutor {
    return async (task, updateProgress) => {
        const ids = params.libraryIds.length ? params.libraryIds : listLibraries().map((library) => library.id)
        const targets = ids.map((id) => getLibrary(id)).filter((library): library is Library => Boolean(library))
        if (!targets.length) {
            throw new Error('没有可扫描的影片库')
        }

        let total = 0
        for (let index = 0; index < targets.length; index++) {
            const library = targets[index]
            const base = Math.round((index / targets.length) * 100)
            const span = Math.round(100 / targets.length)
            const count = await scanLibrary({ libraryId: library.id, folder: library.folder }, updateProgress, base, span)
            total += count
            debug(`[auto-scan] ${library.name} 扫描完成：${count} 部`)
        }
        task.stats = { total, success: total, failure: 0 }
        updateProgress(`定时扫描完成，共 ${total} 部`, 100)
    }
}
