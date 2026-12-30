/** JAVRATE 搜索：按番号定位详情页。站点 2024 后改为 /search/<code>，结果卡片的链接类名是 movie-card-link。 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { fetchPage, isChallengePage } from './http.ts'

const absolute = (siteUrl: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    return siteUrl.replace(/\/$/, '') + (url.startsWith('/') ? url : `/${url}`)
}

export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<void> {
    const code = movieInfo.code.trim().toLowerCase()
    const searchUrl = `${siteUrl.replace(/\/$/, '')}/search/${encodeURIComponent(code)}`
    const headers = {
        referer: siteUrl,
        'user-agent': userAgent
    }
    debug('请求 ' + searchUrl)
    const pageHtml = await fetchPage(searchUrl, headers)
    if (!pageHtml) throw new Error('搜寻没有结果')
    if (isChallengePage(pageHtml)) throw new Error('JAVRATE 被 Cloudflare 拦截，请在服务器上安装 curl 后重试')
    if (pageHtml.includes('未找到') || pageHtml.includes('沒有找到')) throw new Error('搜寻没有结果')

    const $ = cheerio.load(pageHtml)
    // 结果卡片：图片链接 + 标题链接都指向 /movie/detail/，取第一个
    const link = $('a.movie-card-link[href*="/movie/detail/"]').first()
    const href = link.attr('href')
    if (!href) throw new Error('搜寻没有结果')

    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = absolute(siteUrl, href)

    // 搜索页只给压缩过的小图，先用它兜底；详情页会用 og:image 覆盖成更大的
    const thumb = $('.mgn-picture img').first().attr('src') || link.find('img').attr('src')
    if (thumb) movieInfo.fanartUrl = absolute(siteUrl, thumb)
}
