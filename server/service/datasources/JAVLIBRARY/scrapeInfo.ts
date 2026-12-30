/**
 * JAVLIBRARY 详情解析。
 * 当前页面结构：标题 h3 > a（或 #video_title），封面 #video_jacket_img，
 * 资料行 #video_info > .item（.header / .text），演员 #video_cast .star a，
 * 预图 .previewthumbs a。
 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { globalState } from '../../../libs/globalState.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, JavlibBlockedError, normalizeJavlibSite } from './http.ts'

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

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const normalizeDate = (text: string): string => {
    const match = /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/.exec(text)
    if (!match) return text.replace(/\s+/g, ' ').trim()
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`
}

const normalizeRuntime = (text: string): string => {
    const cleaned = text.replace(/\s+/g, ' ').trim()
    if (!cleaned) return ''
    const number = /(\d+)/.exec(cleaned)?.[1]
    if (number) return `${number}分钟`
    return cleaned.replace(/分鐘|分鍾/g, '分钟')
}

export function parseMovieDetail(html: string, pageUrl: string, fallbackCode = ''): Partial<ScrapeInfo> | null {
    const $ = cheerio.load(html)
    const result: Partial<ScrapeInfo> = {}

    /* ---------- 标题 ---------- */
    let title = $('#video_title a, #video_title, h3 > a, h3').first().text().replace(/\s+/g, ' ').trim()
    if (fallbackCode) title = title.replace(new RegExp(`^${escapeRegExp(fallbackCode)}\\s*`, 'i'), '').trim()
    if (fallbackCode && title.includes(fallbackCode)) title = title.replace(fallbackCode, '').trim()
    const cleanTitle = simplify(title)
    if (cleanTitle) result.title = cleanTitle

    /* ---------- 封面 / 背景 ---------- */
    const cover =
        $('#video_jacket_img').first().attr('src') ||
        $('#video_jacket a[href]').first().attr('href') ||
        $('meta[property="og:image"]').attr('content') ||
        ''
    if (cover) result.fanartUrl = absolute(pageUrl, cover)

    /* ---------- 番号：新版 #video_id .text，旧版在资料行里 ---------- */
    const videoId = $('#video_id .text').first().text().replace(/\s+/g, '').trim()
    if (videoId) result.code = videoId

    /* ---------- 资料行 ---------- */
    $('#video_info > .item, #video_info .item').each((_, el) => {
        const $item = $(el)
        const label = $item.find('.header').first().text().replace(/[:：\s]/g, '').trim()
        const value = $item.find('.text').first()
        if (!label || !value.length) return
        const raw = value.text().replace(/\s+/g, ' ').trim()
        if (!raw) return

        if (/識別碼|识别码/.test(label)) {
            if (!result.code) result.code = raw.replace(/\s+/g, '').trim()
        } else if (/發行日期|发行日期|發片日期|发售日期/.test(label)) {
            result.releaseDate = normalizeDate(raw)
        } else if (/長度|长度|片長|片长/.test(label)) {
            result.runtime = normalizeRuntime(raw)
        } else if (/導演|导演/.test(label)) {
            result.director = simplify(raw.replace(/----+/g, ''))
        } else if (/製作商|制作商/.test(label)) {
            result.maker = simplify(raw)
        } else if (/發行商|发行商/.test(label)) {
            result.studio = simplify(raw)
        } else if (/系列/.test(label)) {
            result.series = simplify(raw)
        } else if (/評分|评分/.test(label)) {
            const score = /(\d+(?:\.\d+)?)/.exec(raw.replace(/\s+/g, ''))?.[1]
            if (score) result.score = score
        } else if (/劇情|剧情|簡介|简介/.test(label)) {
            const plot = simplify(raw)
            if (plot) result.plot = plot
        } else if (/類別|类别/.test(label)) {
            const genres: string[] = []
            value.find('a').each((__, link) => {
                const text = simplify($(link).text())
                if (text && !genres.includes(text)) genres.push(text)
            })
            if (genres.length) result.genres = genres
        }
    })
    if (!result.genres?.length) {
        const genres: string[] = []
        $('#video_genres a, #video_genre a').each((_, link) => {
            const text = simplify($(link).text())
            if (text && !genres.includes(text)) genres.push(text)
        })
        if (genres.length) result.genres = genres
    }

    /* ---------- 演员：新版 #video_cast .star a，兼容旧结构 ---------- */
    const actors: string[] = []
    const actorAvatars: { name: string; avatarUrl?: string }[] = []
    $('#video_cast .star a, #video_cast a').each((_, el) => {
        const $a = $(el)
        const name = simplify($a.attr('title') || $a.text())
        if (!name || actors.includes(name)) return
        actors.push(name)
        const img = $a.find('img').first().attr('src') || ''
        actorAvatars.push({ name, avatarUrl: img ? absolute(pageUrl, img) : undefined })
    })
    if (actors.length) {
        result.actors = actors
        result.actorAvatars = actorAvatars
    }

    /* ---------- 预览图：.previewthumbs a（没有时从 img 兜底） ---------- */
    const gallery: string[] = []
    const seenGallery = new Set<string>()
    $('.previewthumbs a').each((_, el) => {
        const $a = $(el)
        const href = $a.attr('href') || $a.find('img').attr('src') || ''
        if (!href || !/\.(jpe?g|png|webp)(\?|$)/i.test(href)) return
        const url = absolute(pageUrl, href)
        if (seenGallery.has(url)) return
        seenGallery.add(url)
        gallery.push(url)
    })
    if (gallery.length) result.gallery = gallery.slice(0, 12)

    return Object.keys(result).length ? result : null
}

const shouldSet = (movieInfo: ScrapeInfo, key: keyof ScrapeInfo): boolean => {
    const current = movieInfo[key]
    if (Array.isArray(current)) return current.length === 0
    return !current
}

export async function scrapeMovieInfo(movieInfo: ScrapeInfo, pageHtml: string | undefined, shouldOverwriteInfo: boolean, userAgent: string): Promise<void> {
    if (!pageHtml) {
        const siteUrl = normalizeJavlibSite(globalState.scrapeSettings?.JAVLIBRARY || 'https://www.javlibrary.com/cn')
        const headers = {
            referer: movieInfo.searchUrl || `${siteUrl}/`,
            'user-agent': userAgent,
            'accept-language': 'zh-CN,zh;q=0.9'
        }
        debug('请求 ' + movieInfo.sourceUrl)
        pageHtml = await fetchPage(movieInfo.sourceUrl as string, headers)
    }
    if (!pageHtml) throw new Error('详情页内容为空')
    if (isChallengePage(pageHtml)) throw new JavlibBlockedError()

    const $ = cheerio.load(pageHtml)
    if (!movieInfo.sourceUrl) {
        const link = $('link[rel=shortlink]').attr('href') || $('link[rel=canonical]').attr('href') || ''
        if (link) movieInfo.sourceUrl = link.startsWith('//') ? `https:${link}` : link
    }
    const pageUrl = movieInfo.sourceUrl || movieInfo.searchUrl || normalizeJavlibSite(globalState.scrapeSettings?.JAVLIBRARY || 'https://www.javlibrary.com/cn')
    const parsed = parseMovieDetail(pageHtml, pageUrl, movieInfo.code)
    if (!parsed) throw new Error('详情页未解析到影片信息')
    for (const [rawKey, value] of Object.entries(parsed)) {
        const key = rawKey as keyof ScrapeInfo
        if (value === undefined || value === null) continue
        if (typeof value === 'string' && !value.trim()) continue
        if (Array.isArray(value) && !value.length) continue
        if (key === 'fanartUrl' || shouldOverwriteInfo || shouldSet(movieInfo, key)) {
            Object.assign(movieInfo, { [key]: value })
        }
    }
}
