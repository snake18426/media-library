/** 7MMTV 搜索：/zh/searchform_search/all/index.html?search_keyword=<番号>...，结果卡片 .col-item .video。 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, MmtvBlockedError } from './http.ts'

const normalizeCode = (value: string): string => String(value || '').replace(/[^0-9a-z]/gi, '').toUpperCase()

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())

/** 规范化站点根：保留语言段（默认 /zh），去掉尾部斜杠 */
export const normalizeMmtvSite = (siteUrl: string): string => {
    const trimmed = (siteUrl || 'https://7mmtv.sx/zh').trim().replace(/\/+$/, '')
    try {
        const url = new URL(trimmed)
        const lang = /^\/(zh|en|ja|ko)(?:\/|$)/.exec(url.pathname)?.[1] || 'zh'
        return `${url.origin}/${lang}`
    } catch {
        return trimmed
    }
}

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, `${base.replace(/\/+$/, '')}/`).toString()
    } catch {
        return url
    }
}

const stripTitleMarks = (title: string): string =>
    simplify(title)
        .replace(/^\[(?:無碼破解|无码破解|中字|中文字幕)\]\s*/i, '')
        .trim()

const codeFromHref = (href: string): string => {
    try {
        const pathname = new URL(href).pathname
        const last = pathname.split('/').filter(Boolean).pop() || ''
        return decodeURIComponent(last.replace(/\.html$/i, ''))
    } catch {
        return ''
    }
}

export const buildSearchUrl = (code: string, siteUrl: string): string =>
    `${normalizeMmtvSite(siteUrl)}/searchform_search/all/index.html?search_keyword=${encodeURIComponent(code.trim())}&search_type=searchall&op=search`

/** 无码破解 / 中字版条目的日期是二次发布日，不是原片发行日；同番号优先选原版条目 */
export const isDerivedReleasePage = (url: string): boolean =>
    /\/reducing-mosaic_content\//i.test(url) || /\/chinese_content\//i.test(url)

const entryRank = (url: string): number => {
    if (isDerivedReleasePage(url)) return /\/chinese_content\//i.test(url) ? 3 : 2
    return 0
}

export interface MmtvSearchCard {
    href: string
    code: string
    title: string
    releaseDate: string
    image: string
}

export function parseSearchResults(html: string, siteUrl: string, wantedCode: string): MmtvSearchCard | null {
    const $ = cheerio.load(html)
    const cards: MmtvSearchCard[] = []
    const seen = new Set<string>()
    $('.col-item .video').each((_, el) => {
        const $card = $(el)
        const $a = $card.find('h3.video-title a').first()
        const href = absolute(siteUrl, $a.attr('href') || $card.find('figure a').first().attr('href') || '')
        if (!href || seen.has(href)) return
        seen.add(href)
        const img = $card.find('img').first()
        const image = absolute(siteUrl, img.attr('data-src') || img.attr('src') || '')
        const rawTitle = simplify($a.text() || img.attr('alt') || '')
        const dateText = $card.find('.video-info .text-muted').first().text()
        const releaseDate = /(\d{4}-\d{2}-\d{2})/.exec(dateText)?.[1] || dateText.trim()
        const code = codeFromHref(href)
        cards.push({ href, code, title: stripTitleMarks(rawTitle), releaseDate, image })
    })
    if (!cards.length) return null
    const wanted = normalizeCode(wantedCode)
    const matched = cards.filter((card) => normalizeCode(card.code) === wanted)
    if (matched.length) {
        // 原版（censored_content / uncensored_content）优先；只有原版不存在时才退回无码破解 / 中字版
        return [...matched].sort((a, b) => entryRank(a.href) - entryRank(b.href))[0]
    }
    return cards.length === 1 ? cards[0] : null
}

export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<void> {
    const searchUrl = buildSearchUrl(movieInfo.code, siteUrl)
    const headers = {
        referer: `${normalizeMmtvSite(siteUrl)}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    debug('请求 ' + searchUrl)
    const pageHtml = await fetchPage(searchUrl, headers)
    if (!pageHtml) throw new Error('搜寻没有结果')
    if (isChallengePage(pageHtml)) throw new MmtvBlockedError()
    const card = parseSearchResults(pageHtml, siteUrl, movieInfo.code)
    if (!card) throw new Error('搜寻没有结果')
    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = card.href
    if (card.title) movieInfo.title = card.title
    if (card.code) movieInfo.code = card.code
    // 原版条目才用其日期；无码破解 / 中字条目日期是二次发布时间，不采用
    if (card.releaseDate && !isDerivedReleasePage(card.href)) movieInfo.releaseDate = card.releaseDate
    if (card.image) movieInfo.fanartUrl = card.image
}
