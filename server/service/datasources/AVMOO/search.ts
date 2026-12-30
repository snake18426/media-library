/** AVMOO 搜索：按番号定位详情页，并记录搜索地址与封面地址。 */
import { $fetch } from 'ofetch'
import { debug } from '../../../utils/logger.ts'
import * as cheerio from 'cheerio'

export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<void> {
    const searchUrl = siteUrl + '/search/' + movieInfo.code
    const headers = {
        referer: siteUrl,
        'user-agent': userAgent
    }
    debug('请求 ' + searchUrl)
    const pageHtml = (await $fetch(searchUrl, { headers })) as string
    if (!pageHtml) {
        throw new Error('搜寻没有结果')
    }
    if (pageHtml.includes('搜寻没有结果')) {
        throw new Error('搜寻没有结果')
    }
    const $ = cheerio.load(pageHtml)
    const elements = $('a[class=movie-box]')
    if (!elements) {
        throw new Error('搜寻没有结果')
    }
    let element
    if (elements.length === 1) {
        element = $(elements[0])
    } else {
        elements.each(function (i, ele) {
            const text = $(ele).find('date').first().text().replace('-', '').replace('_', '').toLowerCase()
            const text1 = movieInfo.code.replace('-', '').replace('_', '').toLowerCase()
            if (text === text1) {
                element = $(ele)
                return false
            }
        })
    }
    if (!element) {
        throw new Error('搜寻没有结果')
    }
    let WebSite = element.attr('href')
    if (!WebSite.startsWith('http')) {
        WebSite = 'https:' + WebSite
    }
    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = WebSite
    movieInfo.fanartUrl = element.find('img').attr('src')
}
