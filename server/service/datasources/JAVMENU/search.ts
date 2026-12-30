/**
 * JAVMENU 搜索：/zh/search?wd=<番号>，结果卡片 .video-list-item .card。
 * 注意：页面上的日期不是可靠发行日，这里不解析 releaseDate。
 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, JavmenuBlockedError, normalizeJavmenuSite } from './http.ts'

const normalizeCode = (value: string): string => String(value || '').replace(/[^0-9a-z]/gi, '').toUpperCase()
const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, `${base.replace(/\/+$/, '')}/`).toString()
    } catch {
        return url
    }
}

export const buildSearchUrl = (code: string, siteUrl: string): string =>
    `${normalizeJavmenuSite(siteUrl)}/search?wd=${encodeURIComponent(code.trim())}`

export interface JavmenuSearchCard {
    href: string
    code: string
    title: string
    image: string
}

export function parseSearchResults(html: string, siteUrl: string, wantedCode: string): JavmenuSearchCard | null {
    const $ = cheerio.load(html)
    const cards: JavmenuSearchCard[] = []
    const seen = new Set<string>()
    $('.video-list-item .card').each((_, el) => {
        const $card = $(el)
        const $link = $card.find('a[href]').first()
        const href = absolute(siteUrl, $link.attr('href') || '')
        if (!href || seen.has(href)) return
        seen.add(href)
        const code = $card.find('.video-card__meta .card-title, h5.card-title').first().text().replace(/\s+/g, '').trim()
        if (!code) return
        const img = $card.find('img').first()
        const image = absolute(siteUrl, img.attr('data-src') || img.attr('src') || '')
        const title = simplify($card.find('.card-text').first().attr('title') || $card.find('.card-text').first().text() || '')
        cards.push({ href, code, title, image })
    })
    if (!cards.length) return null
    const wanted = normalizeCode(wantedCode)
    const exact = cards.find((card) => normalizeCode(card.code) === wanted)
    if (exact) return exact
    return cards.length === 1 ? cards[0] : null
}

export async function searchMovie(movieInfo: ScrapeInfo, siteUrl: string, userAgent: string): Promise<void> {
    const site = normalizeJavmenuSite(siteUrl)
    const searchUrl = buildSearchUrl(movieInfo.code, site)
    const headers = {
        referer: `${site}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
    }
    debug('请求 ' + searchUrl)
    const pageHtml = await fetchPage(searchUrl, headers)
    if (!pageHtml) throw new Error('搜寻没有结果')
    if (isChallengePage(pageHtml)) throw new JavmenuBlockedError()
    const card = parseSearchResults(pageHtml, site, movieInfo.code)
    if (!card) throw new Error('搜寻没有结果')
    movieInfo.searchUrl = searchUrl
    movieInfo.sourceUrl = card.href
    if (card.title) {
        let title = card.title
        if (card.code) title = title.replace(new RegExp(`^${card.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '').trim()
        movieInfo.title = title || card.title
    }
    if (card.code) movieInfo.code = card.code
    if (card.image) movieInfo.fanartUrl = card.image
}
