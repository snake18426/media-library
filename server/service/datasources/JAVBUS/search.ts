/** JAVBUS 搜索：按番号定位详情页，支持有码 / 无码路径（对齐新版 waterfall 卡片结构）。 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, JavbusBlockedError, JavbusHttpError } from './http.ts'

/**
 * 拼 JAVBUS 搜索地址。
 * 有码 / 无码在 JAVBUS 是两个独立目录，无码片（HEYZO、一本道等）只在 /uncensored/ 下能搜到。
 */
export function buildSearchUrl(movieInfo: ScrapeInfo, siteUrl: string): string {
    return `${siteUrl}/${movieInfo.uncensored ? 'uncensored/' : ''}search/${movieInfo.code}&type=&parent=ce`
}

const normalizeCode = (value: string): string => String(value || '').replace(/[^0-9a-z]/gi, '').toUpperCase()

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, base).toString()
    } catch {
        return url
    }
}

export interface JavbusSearchCard {
    href: string
    code: string
    title: string
    releaseDate: string
    poster: string
}

export function parseSearchResults(html: string, siteUrl: string, wantedCode: string): JavbusSearchCard | null {
    const $ = cheerio.load(html)
    const cards: JavbusSearchCard[] = []
    const seen = new Set<string>()
    const items = $('#waterfall .item')
    const links = items.length ? items.find('a.movie-box').toArray() : $('a.movie-box').toArray()
    for (const el of links) {
        const $a = $(el)
        const href = absolute(`${siteUrl.replace(/\/+$/, '')}/`, $a.attr('href') || '')
        if (!href || seen.has(href)) continue
        seen.add(href)
        const dates = $a
            .find('date')
            .map((_, node) => $(node).text().replace(/\s+/g, ' ').trim())
            .get()
            .filter(Boolean)
        const code = dates[0] || ''
        const releaseDate = /(\d{4}-\d{2}-\d{2})/.exec(dates[1] || '')?.[1] || dates[1] || ''
        const img = $a.find('img').first()
        const title = ($a.attr('title') || img.attr('title') || $a.find('.photo-info').text() || '').replace(/\s+/g, ' ').trim()
        const poster = absolute(`${siteUrl.replace(/\/+$/, '')}/`, img.attr('src') || '')
        cards.push({ href, code, title, releaseDate, poster })
    }
    if (!cards.length) return null
    const wanted = normalizeCode(wantedCode)
    const exact = cards.find((card) => normalizeCode(card.code) === wanted)
    if (exact) return exact
    return cards.length === 1 ? cards[0] : null
}

export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<void> {
    const searchUrl = buildSearchUrl(movieInfo, siteUrl)
    const headers = {
        referer: `${siteUrl.replace(/\/+$/, '')}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    debug('请求 ' + searchUrl)
    let pageHtml: string
    try {
        pageHtml = await fetchPage(searchUrl, headers)
    } catch (err) {
        if (err instanceof JavbusHttpError && err.status === 404) throw new Error('沒有您要的結果', { cause: err })
        throw err
    }
    if (!pageHtml) throw new Error('网页未返回内容')
    if (isChallengePage(pageHtml)) throw new JavbusBlockedError()
    if (pageHtml.includes('沒有您要的結果')) throw new Error('沒有您要的結果')

    const card = parseSearchResults(pageHtml, siteUrl, movieInfo.code)
    if (!card) throw new Error('搜寻没有结果')
    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = card.href
    // 搜索卡片兜底；详情解析成功会覆盖
    if (card.title) movieInfo.title = traditionalToSimplified(card.title)
    if (card.releaseDate) movieInfo.releaseDate = card.releaseDate
    /*
     * 有码区的缩略图是竖版海报（约 0.73），可以直接当 poster 用；
     * 无码区的缩略图是横版截图（约 1.78），存成 poster 会被 Jellyfin 拉变形，
     * 因此无码只取背景图，海报交给后续按人脸 / 右半边裁剪。
     */
    if (!movieInfo.uncensored && card.poster) movieInfo.posterUrl = card.poster
}
