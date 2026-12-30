/** AIRAVMN 搜索：/search_result?kw=<番号>，结果卡片 .oneVideo .card。 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, AiravBlockedError } from './http.ts'

const normalizeCode = (value: string): string => String(value || '').replace(/[^0-9a-z]/gi, '').toUpperCase()
const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())

export const normalizeAiravSite = (siteUrl: string): string => (siteUrl || 'https://airavmn.com').trim().replace(/\/+$/, '')

const absolute = (siteUrl: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, `${normalizeAiravSite(siteUrl)}/`).toString()
    } catch {
        return url
    }
}

export const buildSearchUrl = (code: string, siteUrl: string): string =>
    `${normalizeAiravSite(siteUrl)}/search_result?kw=${encodeURIComponent(code.trim())}`

const codeFromTitle = (title: string): string => {
    const match = /^\s*(?:\[[^\]]*\]\s*)*([A-Za-z0-9]+[-_][A-Za-z0-9]+)/.exec(title || '')
    return match?.[1] || ''
}

export interface AiravSearchCard {
    href: string
    code: string
    title: string
    image: string
}

const isDerivedTitle = (title: string): boolean => /无码破解|無碼破解|中文字幕|中字|字幕|无码流出|無碼流出/i.test(title || '')

/** 同番号存在多个版本时优先原版，避免选到无码破解 / 中文字幕等二次发布页 */
const entryRank = (card: AiravSearchCard): number => (isDerivedTitle(card.title) ? 1 : 0)

export function parseSearchResults(html: string, siteUrl: string, wantedCode: string): AiravSearchCard | null {
    const $ = cheerio.load(html)
    const cards: AiravSearchCard[] = []
    const seen = new Set<string>()
    $('.oneVideo .card').each((_, el) => {
        const $card = $(el)
        const $a = $card.find('a[href*="/video?hid="]').first()
        const href = absolute(siteUrl, $a.attr('href') || '')
        if (!href || seen.has(href)) return
        seen.add(href)
        const title = simplify($card.find('h5').first().text() || $a.find('img').attr('alt') || '')
        const image = absolute(siteUrl, $a.find('img').first().attr('src') || '')
        const code = codeFromTitle(title)
        cards.push({ href, code, title, image })
    })
    if (!cards.length) return null
    const wanted = normalizeCode(wantedCode)
    const matched = cards.filter((card) => normalizeCode(card.code) === wanted)
    if (matched.length) return [...matched].sort((a, b) => entryRank(a) - entryRank(b))[0]
    return cards.length === 1 ? cards[0] : null
}

export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<void> {
    const searchUrl = buildSearchUrl(movieInfo.code, siteUrl)
    const headers = {
        referer: `${normalizeAiravSite(siteUrl)}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    debug('请求 ' + searchUrl)
    const pageHtml = await fetchPage(searchUrl, headers)
    if (!pageHtml) throw new Error('搜寻没有结果')
    if (isChallengePage(pageHtml)) throw new AiravBlockedError()
    const card = parseSearchResults(pageHtml, siteUrl, movieInfo.code)
    if (!card) throw new Error('搜寻没有结果')
    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = card.href
    if (card.title) movieInfo.title = card.title.replace(new RegExp(`^${card.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '').trim() || card.title
    if (card.code) movieInfo.code = card.code
    if (card.image) movieInfo.fanartUrl = card.image
}
