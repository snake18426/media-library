/** JAVMENU 数据源入口：先搜索详情页，再抓取影片资料（不解析发行日期）。 */
import { searchMovie } from './search.ts'
import { getMovieInfo } from './fetchInfo.ts'

export default async function (code: string, siteUrl: string, browserUserAgent: string, uncensored = false): Promise<ScrapeInfo> {
    const movieInfo: ScrapeInfo = { code, uncensored }
    try {
        await searchMovie(movieInfo, siteUrl, browserUserAgent)
        if (movieInfo.sourceUrl) await getMovieInfo(movieInfo, browserUserAgent)
    } catch (error) {
        console.error('[JAVMENU]', error instanceof Error ? error.message : error)
    }
    return movieInfo
}
