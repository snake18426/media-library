/** JAVRATE 数据源入口：先搜索详情页，再抓取影片资料。 */
import { searchMovie } from '../../datasources/JAVRATE/search.ts'
import { getMovieInfo } from '../../datasources/JAVRATE/fetchInfo.ts'

/**
 * @param {string} 识别码
 * @param {string} 网站地址
 * @param {string} 浏览器标识
 * @param {boolean} 是否无码（部分站点无码走独立路径）
 * @returns {Promise<影片信息类>}
 * */
export default async function (code: string, siteUrl: string, browserUserAgent: string, uncensored = false): Promise<ScrapeInfo> {
    const movieInfo: ScrapeInfo = { code, uncensored }
    try {
        await searchMovie(movieInfo, siteUrl, browserUserAgent)
        if (movieInfo.sourceUrl) {
            await getMovieInfo(movieInfo, browserUserAgent)
        }
    } catch (error) {
        console.error(error)
    }
    return movieInfo
}
