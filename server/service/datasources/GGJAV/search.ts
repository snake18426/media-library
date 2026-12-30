/** GGJAV 搜索：/main/search?string=<番号>，结果卡片为 .item a.item_thumb[href*="/main/video?id="]。 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, GgjavBlockedError } from './http.ts'

const normalizeCode = (value: string): string => String(value || '').replace(/[^0-9a-z]/gi, '').toUpperCase()

export const normalizeGgjavSite = (siteUrl: string): string => (siteUrl || 'https://ggjav.com').trim().replace(/\/+$/, '')

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())

/** 去掉标题前的 [中文字幕] / [中字] / [無碼破解] 等版本标记 */
const stripTitleTags = (value: string): string =>
    simplify(value)
        .replace(/^(?:\[(?:中文字幕|中字|無碼破解|无码破解|無碼流出|无码流出)\]\s*)+/i, '')
        .trim()

const absolute = (siteUrl: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, `${normalizeGgjavSite(siteUrl)}/`).toString()
    } catch {
        return url
    }
}

export const buildSearchUrl = (code: string, siteUrl: string): string =>
    `${normalizeGgjavSite(siteUrl)}/main/search?string=${encodeURIComponent(code.trim())}`

const codeFromTitle = (title: string): string => {
    const match = /^\s*(?:\[[^\]]*\]\s*)*([A-Za-z0-9]+[-_][A-Za-z0-9]+)/.exec(title || '')
    return match?.[1] || ''
}

export interface GgjavSearchCard {
    href: string
    title: string
    image: string
    code: string
}

export function parseSearchResults(html: string, siteUrl: string, wantedCode: string): GgjavSearchCard | null {
    const $ = cheerio.load(html)
    const cards: GgjavSearchCard[] = []
    const seen = new Set<string>()
    $('a.item_thumb[href*="/main/video?id="]').each((_, el) => {
        const $a = $(el)
        const href = absolute(siteUrl, $a.attr('href') || '')
        if (!href || seen.has(href)) return
        seen.add(href)
        const item = $a.closest('.item')
        const rawTitle = simplify(item.find('.item_title a').first().text() || $a.find('img').attr('alt') || '')
        const title = stripTitleTags(rawTitle)
        const image = absolute(siteUrl, $a.find('img').first().attr('src') || '')
        cards.push({ href, title, image, code: codeFromTitle(rawTitle) })
    })
    if (!cards.length) return null
    const wanted = normalizeCode(wantedCode)
    const exact = cards.find((card) => normalizeCode(card.code) === wanted)
    if (exact) return exact
    return cards.length === 1 ? cards[0] : null
}

export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<void> {
    const searchUrl = buildSearchUrl(movieInfo.code, siteUrl)
    const headers = {
        referer: `${normalizeGgjavSite(siteUrl)}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    debug('请求 ' + searchUrl)
    const pageHtml = await fetchPage(searchUrl, headers)
    if (!pageHtml) throw new Error('搜寻没有结果')
    if (isChallengePage(pageHtml)) throw new GgjavBlockedError()
    const card = parseSearchResults(pageHtml, siteUrl, movieInfo.code)
    if (!card) throw new Error('搜寻没有结果')
    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = card.href
    if (card.title) movieInfo.title = card.title
    if (card.code) movieInfo.code = card.code
    if (card.image) movieInfo.fanartUrl = card.image
}
