/**
 * 7MMTV 详情解析：优先读取页面 JSON-LD VideoObject
 * （name / identifier / image / uploadDate / actor / genre / director / productionCompany / publisher）。
 * uploadDate 只在原版（censored_content / uncensored_content）页面采作发行日；
 * 无码破解 / 中字页的日期是二次发布时间，不能当原片发行日。
 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, MmtvBlockedError } from './http.ts'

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

const stripTitleMarks = (title: string): string =>
    simplify(title)
        .replace(/^\[(?:無碼破解|无码破解|中字|中文字幕)\]\s*/i, '')
        .trim()

const asName = (value: unknown): string => {
    if (typeof value === 'string') return simplify(value)
    if (value && typeof value === 'object' && 'name' in value) return simplify(String((value as { name: unknown }).name || ''))
    if (Array.isArray(value)) return value.map(asName).filter(Boolean).join('、')
    return ''
}

function parseVideoObject(html: string): Record<string, unknown> | null {
    const $ = cheerio.load(html)
    const scripts = $('script[type="application/ld+json"]')
    for (let index = 0; index < scripts.length; index++) {
        const raw = scripts.eq(index).html()
        if (!raw) continue
        try {
            const data = JSON.parse(raw) as unknown
            const candidates = Array.isArray(data) ? data : [data]
            for (const candidate of candidates) {
                if (candidate && typeof candidate === 'object' && (candidate as { '@type'?: string })['@type'] === 'VideoObject') {
                    return candidate as Record<string, unknown>
                }
            }
        } catch {
            // 忽略损坏的 JSON-LD
        }
    }
    return null
}

export function parseMovieDetail(html: string, pageUrl: string, fallbackCode = ''): Partial<ScrapeInfo> | null {
    const result: Partial<ScrapeInfo> = {}
    const video = parseVideoObject(html)

    if (video) {
        const rawName = asName(video.name)
        let title = stripTitleMarks(rawName)
        const codeHint = fallbackCode || String(video.identifier || '')
        if (codeHint) title = title.replace(new RegExp(`^${escapeRegExp(codeHint)}\\s*`, 'i'), '').trim()
        if (title) result.title = title

        const identifier = String(video.identifier || '').trim()
        if (identifier) result.code = identifier
        else if (fallbackCode) result.code = fallbackCode

        const image = typeof video.image === 'string' ? video.image : typeof video.thumbnailUrl === 'string' ? video.thumbnailUrl : ''
        if (image) result.fanartUrl = absolute(pageUrl, image)

        const uploadDate = String(video.uploadDate || '')
        const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(uploadDate)
        // 无码破解 / 中字页的 uploadDate 是二次发布日，不采用
        if (dateMatch && !/\/reducing-mosaic_content\/|\/chinese_content\//i.test(pageUrl)) result.releaseDate = dateMatch[1]

        const genres: string[] = []
        const rawGenres = Array.isArray(video.genre) ? video.genre : typeof video.genre === 'string' ? [video.genre] : []
        for (const genre of rawGenres) {
            const text = simplify(String(genre || ''))
            if (text && !genres.includes(text)) genres.push(text)
        }
        if (genres.length) result.genres = genres

        const actors: string[] = []
        const rawActors = Array.isArray(video.actor) ? video.actor : video.actor ? [video.actor] : []
        for (const actor of rawActors) {
            const name = asName(actor)
            if (name && !actors.includes(name)) actors.push(name)
        }
        if (actors.length) result.actors = actors

        const director = asName(video.director)
        if (director) result.director = director
        const maker = asName(video.productionCompany)
        if (maker) result.maker = maker
        const studio = asName(video.publisher)
        if (studio) result.studio = studio
    }

    // 页面没有 JSON-LD 时用标题与封面兜底
    if (!result.title) {
        const $ = cheerio.load(html)
        const heading = simplify($('h1').first().text())
        let title = stripTitleMarks(heading)
        if (fallbackCode) title = title.replace(new RegExp(`^${escapeRegExp(fallbackCode)}\\s*`, 'i'), '').trim()
        if (title) result.title = title
        const image = $('meta[property="og:image"]').attr('content') || ''
        if (image && !result.fanartUrl) result.fanartUrl = absolute(pageUrl, image)
    }

    /* ---------- 预览图：前 3 张在 #fullvideo_showallcg，其余在 Show All CG 的 JS 数组里 ---------- */
    const $page = cheerio.load(html)
    const gallery: string[] = []
    const seenGallery = new Set<string>()
    const pushGallery = (raw: string): void => {
        const src = String(raw || '').trim()
        if (!src || !/\.(jpe?g|png|webp)(\?|$)/i.test(src)) return
        const url = absolute(pageUrl, src)
        if (seenGallery.has(url)) return
        seenGallery.add(url)
        gallery.push(url)
    }
    $page('#fullvideo_showallcg img').each((_, el) => {
        pushGallery($page(el).attr('src') || $page(el).attr('data-src') || '')
    })
    const arrayPattern = /fullvideo_showallcg_arr\[\d+\]\s*=\s*['"]([^'"]+)['"]/g
    let match: RegExpExecArray | null
    while ((match = arrayPattern.exec(html))) pushGallery(match[1])
    if (gallery.length) result.gallery = gallery.slice(0, 12)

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
    if (isChallengePage(pageHtml)) throw new MmtvBlockedError()
    const parsed = parseMovieDetail(pageHtml, movieInfo.sourceUrl as string, movieInfo.code)
    if (!parsed) throw new Error('详情页未解析到影片信息')
    for (const [key, value] of Object.entries(parsed)) {
        if (value === undefined || value === null) continue
        if (typeof value === 'string' && !value.trim()) continue
        if (Array.isArray(value) && !value.length) continue
        Object.assign(movieInfo, { [key]: value })
    }
}
