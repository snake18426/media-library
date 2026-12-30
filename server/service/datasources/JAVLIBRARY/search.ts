/** JAVLIBRARY 搜索：按番号定位详情页，必要时先解析搜索结果页（适配当前 /cn/vl_searchbyid.php 结构）。 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { fetchPage, isChallengePage, JavlibBlockedError, normalizeJavlibSite } from './http.ts'
import { scrapeMovieInfo } from './scrapeInfo.ts'

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    const normalized = url.startsWith('//') ? `https:${url}` : url
    try {
        return new URL(normalized, `${base.replace(/\/+$/, '')}/`).toString()
    } catch {
        return normalized
    }
}

const normalizeCode = (value: string): string => String(value || '').replace(/[^0-9a-z]/gi, '').toUpperCase()

export const buildSearchUrl = (code: string, siteUrl: string): string =>
    `${normalizeJavlibSite(siteUrl)}/vl_searchbyid.php?keyword=${encodeURIComponent(code)}`

export interface JavlibSearchCard {
    href: string
    code: string
    title: string
    poster: string
}

/** 搜索结果页解析；返回 null 表示不是结果列表（可能已是详情页或没有结果） */
export function parseSearchResults(html: string, siteUrl: string, wantedCode: string): JavlibSearchCard | null {
    const $ = cheerio.load(html)
    const cards: JavlibSearchCard[] = []
    const seen = new Set<string>()
    const links = $('.videos > .video > a, .videos .video > a').toArray()
    const fallback = links.length ? links : $('.video > a[href*="?v="], a[href*="?v="]').toArray()
    for (const el of fallback) {
        const $a = $(el)
        const href = absolute(`${normalizeJavlibSite(siteUrl)}/`, $a.attr('href') || '')
        if (!href || seen.has(href)) continue
        seen.add(href)
        const code = $a.find('.id').first().text().replace(/\s+/g, '').trim()
        const title = ($a.attr('title') || $a.find('.title').text() || '').replace(/\s+/g, ' ').trim()
        const img = $a.find('img').first().attr('src') || ''
        cards.push({ href, code, title, poster: img ? absolute(`${normalizeJavlibSite(siteUrl)}/`, img) : '' })
    }
    if (!cards.length) return null
    const wanted = normalizeCode(wantedCode)
    const matched = cards.filter((card) => normalizeCode(card.code) === wanted)
    if (matched.length) {
        return matched.find((card) => !card.title.includes('ブルーレイディスク')) || matched[0]
    }
    return cards.length === 1 ? cards[0] : null
}

/** 返回 true 表示搜索页直接就是详情页，且资料已经解析完成 */
export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<boolean> {
    const searchUrl = buildSearchUrl(movieInfo.code, siteUrl)
    const headers = {
        referer: `${normalizeJavlibSite(siteUrl)}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    debug('请求 ' + searchUrl)
    const pageHtml = await fetchPage(searchUrl, headers)
    if (!pageHtml) throw new Error('搜寻没有结果')
    if (isChallengePage(pageHtml)) throw new JavlibBlockedError()
    if (/沒有您要的結果|没有您要的结果|搜尋沒有結果|搜索没有结果|沒有找到|没有找到/.test(pageHtml)) {
        throw new Error('搜寻没有结果')
    }
    const $ = cheerio.load(pageHtml)
    if ($('#video_jacket_img, #video_id, #video_cast, #video_info').length) {
        // 唯一匹配会直接跳转到详情页，复用这份 HTML 避免再请求一次
        movieInfo.searchUrl = searchUrl
        await scrapeMovieInfo(movieInfo, pageHtml, false, userAgent)
        return true
    }

    const card = parseSearchResults(pageHtml, siteUrl, movieInfo.code)
    if (!card) throw new Error('搜寻没有结果')
    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = card.href
    if (card.poster) movieInfo.posterUrl = card.poster
    return false
}
