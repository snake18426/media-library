/** JAVLIBRARY 数据源入口：搜索后直接解析详情页。 */
import { searchMovie } from '../../datasources/JAVLIBRARY/search.ts'
import { scrapeMovieInfo } from '../../datasources/JAVLIBRARY/scrapeInfo.ts'

/**
 * @param {string} 识别码
 * @param {string} 网站地址
 * @param {string} 浏览器标识
 * @param {boolean} 是否无码（部分站点无码走独立路径）
 * @returns {Promise<影片信息>}
 * */
export default async function (code: string, siteUrl: string, browserUserAgent: string, uncensored = false): Promise<ScrapeInfo> {
    const movieInfo: ScrapeInfo = { code, uncensored }
    try {
        const detailLoaded = await searchMovie(movieInfo, siteUrl, browserUserAgent)
        if (!detailLoaded) await scrapeMovieInfo(movieInfo, undefined, false, browserUserAgent)
    } catch (error) {
        console.error('JAVLIBRARY 采集失败：', error instanceof Error ? error.message : error)
        throw error
    }
    return movieInfo
}
