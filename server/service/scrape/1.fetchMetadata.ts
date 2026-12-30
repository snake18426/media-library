/** 整理步骤 1：按单源 / 多源采集影片资料并合并。 */
import { traditionalToSimplified } from '../../libs/chineseConvert.ts'
import { globalState } from '../../libs/globalState.ts'
import { normalizeFieldSources } from '../../../types.ts'
import { mergeMovieInfo } from '../scrape/mergeMetadata.ts'
import { dataSourceRegistry, availableSources } from '../datasources/registry.ts'
import { appendScrapeLog } from '../scrapeLog.ts'

/**
 * 当前类型的源顺序：用户配置优先，未列出的按注册表内置顺序补在后面。
 */
function getSourceOrder(isUncensored: boolean): SiteKey[] {
    const available = availableSources(isUncensored)
    const configured = (isUncensored ? globalState.scrapeSettings.sourcePriority?.uncensored : globalState.scrapeSettings.sourcePriority?.censored) || []
    const ordered = configured.filter((source) => available.includes(source))
    /*
     * 配置过的列表就是白名单：在设置里删掉的源不该再被偷偷加回来。
     * 只有一个都没配时才退回注册表里的全部可用源。
     */
    return ordered.length ? ordered : available
}

/** 单源采集：校验数据源是否支持当前类型，并调用对应站点采集器。 */
async function fetchSingleSource(source: SiteKey, isUncensored: boolean, movieInfo: MovieListItem): Promise<{ source: SiteKey; data: ScrapeInfo }> {
    const config = dataSourceRegistry[source]
    if (!config || !(isUncensored ? config.supportsUncensored : config.supportsCensored)) {
        throw new Error(`没有这个数据源：${source}`)
    }
    const siteUrl = globalState.scrapeSettings[source]
    if (!siteUrl) throw new Error(`没有配置 ${source} 数据源地址`)
    const data = await config.fetch(movieInfo.code, siteUrl, globalState.scrapeSettings.userAgent, isUncensored)
    return { source: source, data: data }
}

/** 多源并发采集：过滤掉未配置 / 不支持的源，失败的源只告警不阻断。 */
/** 字段中文名：日志里直接写「取到 标题、发行日期、标签」，比一串英文键好读 */
const FIELD_LABELS: [keyof ScrapeInfo, string][] = [
    ['title', '标题'],
    ['releaseDate', '发行日期'],
    ['runtime', '时长'],
    ['genres', '标签'],
    ['actors', '演员'],
    ['director', '导演'],
    ['series', '系列'],
    ['studio', '发行商'],
    ['maker', '制作商'],
    ['score', '评分'],
    ['plot', '剧情'],
    ['posterUrl', '竖版封面'],
    ['fanartUrl', '背景图'],
    ['gallery', '剧照']
]

const describeFields = (data: ScrapeInfo): string => {
    const hit = FIELD_LABELS.filter(([key]) => {
        const value = data[key]
        return Array.isArray(value) ? value.length > 0 : Boolean(value)
    }).map(([, label]) => label)
    return hit.length ? hit.join('、') : '无'
}

async function fetchMultiSource(
    isUncensored: boolean,
    priority: SiteKey[],
    movieInfo: MovieListItem,
    taskId: string
): Promise<{ source: SiteKey; data: ScrapeInfo }[]> {
    const enabledSources = priority.filter((source) => dataSourceRegistry[source] && availableSources(isUncensored).includes(source) && globalState.scrapeSettings[source])
    if (!enabledSources.length) throw new Error('没有配置任何数据源地址')

    appendScrapeLog({ taskId, code: movieInfo.code, level: 'info', stage: '采集', message: `并发请求 ${enabledSources.length} 个源：${enabledSources.join('、')}` })

    const results = await Promise.allSettled(enabledSources.map((source) => fetchSingleSource(source, isUncensored, movieInfo)))
    results.forEach((result, index) => {
        const source = enabledSources[index]
        if (result.status === 'rejected') {
            const reason = result.reason instanceof Error ? result.reason.message : String(result.reason)
            console.warn('数据源采集失败：', reason)
            appendScrapeLog({ taskId, code: movieInfo.code, level: 'warn', stage: '采集', message: `${source}：失败 · ${reason}` })
            return
        }
        appendScrapeLog({
            taskId,
            code: movieInfo.code,
            level: 'info',
            stage: '采集',
            message: `${source}：取到 ${describeFields(result.value.data)}`
        })
    })
    return results.filter((result) => result.status === 'fulfilled').map((result) => result.value)
}

/**
 * 采集影片资料。单源失败会向上抛出；“多源”模式下按优先级合并可用结果。
 */
export async function fetchMovieInfo(movieInfo: MovieListItem, censoredSource: string, uncensoredSource: string, taskId = ''): Promise<void> {
    movieInfo.title = ''
    const isUncensoredCode = movieInfo.uncensored
    const selectedSource = isUncensoredCode ? uncensoredSource : censoredSource
    const priority = getSourceOrder(isUncensoredCode)
    const mode = selectedSource === 'multi' ? '多源合并' : `单源 ${selectedSource}`
    appendScrapeLog({ taskId, code: movieInfo.code, level: 'info', stage: '采集', message: `${mode} · 请求 ${movieInfo.code}` })

    const results =
        selectedSource === 'multi'
            ? await fetchMultiSource(isUncensoredCode, priority, movieInfo, taskId)
            : await fetchSingleSource(selectedSource as SiteKey, isUncensoredCode, movieInfo).then((result) => {
                  appendScrapeLog({ taskId, code: movieInfo.code, level: 'info', stage: '采集', message: `${result.source}：取到 ${describeFields(result.data)}` })
                  return [result]
              })

    const allFieldSources = normalizeFieldSources(globalState.scrapeSettings.fieldSources)
    const bestResult =
        results.length === 1
            ? results[0].data
            : mergeMovieInfo(results, {
                  order: priority,
                  fields: isUncensoredCode ? allFieldSources.uncensored : allFieldSources.censored
              })
    if (!bestResult || !bestResult.title) {
        throw new Error('没有获取到影片信息！')
    }
    // 多源时说明最终采用哪一份，排查「字段为什么是这个值」全靠这条
    if (results.length > 1) {
        const adopted = results.find((result) => result.data.title && result.data.title === bestResult.title)
        appendScrapeLog({
            taskId,
            code: movieInfo.code,
            level: 'info',
            stage: '合并',
            message: adopted ? `标题等主字段采用 ${adopted.source}，其余字段按优先级补齐` : '按优先级逐字段合并完成'
        })
    }
    /*
     * 只覆盖「抓到了内容」的字段：
     * 某些源会返回空标题/空简介，整对象 assign 会把原本的资料清掉（重新刮削时特别致命）。
     */
    const filled = Object.fromEntries(
        Object.entries(bestResult).filter(([, value]) => {
            if (value === null || value === undefined) return false
            if (typeof value === 'string') return value.trim().length > 0
            if (Array.isArray(value)) return value.length > 0
            return true
        })
    )
    Object.assign(movieInfo, filled)
    // 背景图主地址下载失败时按源优先级换下一个源的图，避免单个图床不可达就让整部片失败
    movieInfo.fanartCandidates = [
        ...new Set(
            [bestResult.fanartUrl, ...results.map((result) => result.data.fanartUrl)]
                .map((url) => (typeof url === 'string' ? url.trim() : ''))
                .filter(Boolean)
        )
    ]

    movieInfo.title = traditionalToSimplified(movieInfo.title)
        .replace(/^(?:\[(?:中文字幕|中字|無碼破解|无码破解|無碼流出|无码流出)\]\s*)+/i, '')
        .trim()
    movieInfo.plot = traditionalToSimplified(movieInfo.plot || '')
    if (movieInfo.code) movieInfo.code = movieInfo.code.trim()
    if (!movieInfo.runtime) movieInfo.runtime = ''
    if (movieInfo.actors?.length) {
        // 数据源多为繁体，演员名与标签一起转简体，否则「桃谷エリカ」类名会在演员页分叉
        movieInfo.actors = [...new Set(movieInfo.actors.map((actor) => traditionalToSimplified(actor.trim())).filter(Boolean))]
    }
    if (movieInfo.genres) {
        movieInfo.genres = movieInfo.genres
            .map((item) => traditionalToSimplified(item))
            .filter((item) => !globalState.excludedGenresExact.includes(item) && !globalState.excludedGenresFuzzy.some((keyword) => item.includes(keyword)))
    } else {
        movieInfo.genres = []
    }
}
