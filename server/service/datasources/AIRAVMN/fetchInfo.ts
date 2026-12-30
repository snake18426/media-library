/**
 * AIRAVMN 详情解析：
 * 标题 .video-title h1，剧情 .video-info > p，发布日 .video-item，
 * 信息列表 .info-list li（番號 / 女優 / 標籤 / 廠商 / 系列），封面 og:image。
 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, AiravBlockedError } from './http.ts'

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, base).toString()
    } catch {
        return url
    }
}

const normalizeDate = (text: string): string => {
    const match = /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/.exec(text)
    if (!match) return text.replace(/\s+/g, ' ').trim()
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`
}

export function parseMovieDetail(html: string, pageUrl: string, fallbackCode = ''): Partial<ScrapeInfo> | null {
    const $ = cheerio.load(html)
    const result: Partial<ScrapeInfo> = {}

    let title = simplify($('.video-title h1').first().text() || $('h1').first().text())
    if (fallbackCode) title = title.replace(new RegExp(`^${escapeRegExp(fallbackCode)}\\s*`, 'i'), '').trim()
    if (title) result.title = title

    const cover = $('meta[property="og:image"]').attr('content') || $('.video-lazy-poster img').first().attr('src') || ''
    if (cover) result.fanartUrl = absolute(pageUrl, cover)

    const dateText = $('.video-item .me-4').first().text() || $('.video-item').first().text()
    const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(dateText)
    if (dateMatch) result.releaseDate = normalizeDate(dateMatch[1])

    const plot = simplify($('.video-info > p').first().text())
    if (plot) result.plot = plot

    $('.info-list li').each((_, el) => {
        const $li = $(el)
        const raw = $li.text().replace(/\s+/g, ' ').trim()
        const label = /^([^:：]+)[:：]/.exec(raw)?.[1]?.replace(/\s+/g, '') || ''
        if (!label) return
        const linkTexts = $li
            .find('a')
            .map((__, link) => simplify($(link).text()))
            .get()
            .filter(Boolean)
        const spanText = simplify($li.find('span').first().text())

        if (/番號|番号/.test(label)) {
            const code = spanText || raw.replace(/^[^:：]+[:：]\s*/, '').trim()
            if (code) result.code = code
        } else if (/女優|女优/.test(label)) {
            const actors = [...new Set(linkTexts.length ? linkTexts : raw.replace(/^[^:：]+[:：]\s*/, '').split(/[,，、]/).map(simplify).filter(Boolean))]
            if (actors.length) result.actors = actors
        } else if (/標籤|标签/.test(label)) {
            const genres = [...new Set(linkTexts.length ? linkTexts : raw.replace(/^[^:：]+[:：]\s*/, '').split(/[,，、]/).map(simplify).filter(Boolean))]
            if (genres.length) result.genres = genres
        } else if (/導演|导演/.test(label)) {
            const director = linkTexts[0] || raw.replace(/^[^:：]+[:：]\s*/, '').trim()
            if (director) result.director = simplify(director)
        } else if (/製作商|制作商|廠商|厂商/.test(label)) {
            const maker = linkTexts[0] || raw.replace(/^[^:：]+[:：]\s*/, '').trim()
            if (maker) result.maker = simplify(maker)
        } else if (/發行商|发行商/.test(label)) {
            const studio = linkTexts[0] || raw.replace(/^[^:：]+[:：]\s*/, '').trim()
            if (studio) result.studio = simplify(studio)
        } else if (/系列/.test(label)) {
            const series = linkTexts[0] || raw.replace(/^[^:：]+[:：]\s*/, '').trim()
            if (series) result.series = simplify(series)
        } else if (/時長|时长|片長|片长/.test(label)) {
            const runtime = raw.replace(/^[^:：]+[:：]\s*/, '').trim().replace(/\s+/g, ' ')
            if (runtime) result.runtime = runtime.replace(/分鐘|分鍾/g, '分钟')
        } else if (/評分|评分/.test(label)) {
            const score = /(\d+(?:\.\d+)?)/.exec(raw.replace(/\s+/g, ''))?.[1]
            if (score) result.score = score
        }
    })

    if (!result.code && fallbackCode) result.code = fallbackCode
    return Object.keys(result).length ? result : null
}

export async function getMovieInfo(movieInfo: ScrapeInfo, userAgent: string): Promise<void> {
    debug('请求 ' + movieInfo.sourceUrl)
    const headers = {
        referer: movieInfo.searchUrl || movieInfo.sourceUrl,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    const pageHtml = await fetchPage(movieInfo.sourceUrl as string, headers)
    if (!pageHtml) throw new Error('详情页内容为空')
    if (isChallengePage(pageHtml)) throw new AiravBlockedError()
    const parsed = parseMovieDetail(pageHtml, movieInfo.sourceUrl as string, movieInfo.code)
    if (!parsed) throw new Error('详情页未解析到影片信息')
    for (const [key, value] of Object.entries(parsed)) {
        if (value === undefined || value === null) continue
        if (typeof value === 'string' && !value.trim()) continue
        if (Array.isArray(value) && !value.length) continue
        Object.assign(movieInfo, { [key]: value })
    }
}
