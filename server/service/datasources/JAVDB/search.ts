/** JAVDB 搜索：按番号定位详情页（对齐当前 /search?q=...&f=all 页面结构）。 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, isLoginPage, JavdbBlockedError, JavdbLoginError, normalizeJavdbSite } from './http.ts'

const absolute = (siteUrl: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, `${normalizeJavdbSite(siteUrl)}/`).toString()
    } catch {
        return normalizeJavdbSite(siteUrl) + (url.startsWith('/') ? url : `/${url}`)
    }
}

const normalizeCode = (value: string): string => String(value || '').replace(/[^0-9a-z]/gi, '').toUpperCase()

export const buildSearchUrl = (code: string, siteUrl: string): string =>
    `${normalizeJavdbSite(siteUrl)}/search?q=${encodeURIComponent(code)}&f=all`

export interface JavdbSearchCard {
    href: string
    code: string
    title: string
    releaseDate: string
    score: string
    cover: string
}

/** 解析搜索页结果卡片，挑出番号匹配的那一条；离线单测直接喂 HTML */
export function parseSearchResults(html: string, siteUrl: string, wantedCode: string): JavdbSearchCard | null {
    const $ = cheerio.load(html)
    const cards: JavdbSearchCard[] = []
    const seenHref = new Set<string>()

    const pushCard = (item: ReturnType<typeof $>): void => {
        const link = item.find('a.box, a[href*="/v/"]').first()
        const href = link.attr('href') || ''
        if (!href || seenHref.has(href)) return
        seenHref.add(href)

        const code = link.find('.video-title strong').first().text().trim()
        const titleNode = link.find('.video-title').first().clone()
        titleNode.find('strong').remove()
        const title = titleNode.text().replace(/\s+/g, ' ').trim() || (link.attr('title') || '').replace(/\s+/g, ' ').trim()
        const metaText = link.find('.meta').first().text().replace(/\s+/g, ' ').trim()
        const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(metaText)
        const scoreText = link.find('.score .value').first().text().replace(/\s+/g, '')
        const scoreMatch = /(\d+(?:\.\d+)?)/.exec(scoreText)
        const coverSrc = link.find('.cover img, img').first().attr('src') || ''
        cards.push({
            href: absolute(siteUrl, href),
            code,
            title,
            releaseDate: dateMatch?.[1] || metaText,
            score: scoreMatch?.[1] || '',
            cover: absolute(siteUrl, coverSrc)
        })
    }

    const scoped = $('.movie-list .item')
    if (scoped.length) scoped.each((_, el) => pushCard($(el)))
    else $('.item').each((_, el) => pushCard($(el)))

    if (!cards.length) return null
    const wanted = normalizeCode(wantedCode)
    const exact = cards.find((card) => normalizeCode(card.code) === wanted)
    if (exact) return exact
    // 只有一个结果时放宽（站点偶尔会改番号写法），多个结果必须精确命中避免抓错片
    return cards.length === 1 ? cards[0] : null
}

export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<void> {
    const searchUrl = buildSearchUrl(movieInfo.code, siteUrl)
    const headers = {
        referer: `${normalizeJavdbSite(siteUrl)}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    debug('请求 ' + searchUrl)
    const pageHtml = await fetchPage(searchUrl, headers)
    if (!pageHtml) throw new Error('搜寻没有结果')
    if (isChallengePage(pageHtml)) throw new JavdbBlockedError()
    if (isLoginPage(pageHtml)) throw new JavdbLoginError()
    if (pageHtml.includes('沒有您要的結果') || pageHtml.includes('没有您要的结果') || pageHtml.includes('沒有找到')) {
        throw new Error('搜寻没有结果')
    }

    const card = parseSearchResults(pageHtml, siteUrl, movieInfo.code)
    if (!card) throw new Error('搜寻没有结果')

    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = card.href
    // 搜索结果卡片先兜底，详情页解析成功会覆盖；这样详情页要求登录时至少还有标题/日期/评分/封面
    if (card.title) movieInfo.title = traditionalToSimplified(card.title)
    if (card.code) movieInfo.code = card.code
    if (card.releaseDate) movieInfo.releaseDate = card.releaseDate
    if (card.score) movieInfo.score = card.score
    if (card.cover) movieInfo.fanartUrl = card.cover
}
