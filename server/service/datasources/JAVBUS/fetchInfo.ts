/** JAVBUS 详情解析：读取标题、信息面板、演员（含头像）、类别与样品图。 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, JavbusBlockedError } from './http.ts'

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, base).toString()
    } catch {
        return url
    }
}

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const normalizeDate = (text: string): string => {
    const match = /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/.exec(text)
    if (!match) return text.replace(/\s+/g, ' ').trim()
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`
}

const normalizeRuntime = (text: string): string => text.replace(/\s+/g, ' ').trim().replace(/分鐘|分鍾/g, '分钟')

/** 离线可测的详情解析：返回只含解析到字段的对象 */
export function parseMovieDetail(html: string, pageUrl: string, fallbackCode = ''): Partial<ScrapeInfo> | null {
    const $ = cheerio.load(html)
    const result: Partial<ScrapeInfo> = {}

    let title = $('h3').first().text().replace(/\s+/g, ' ').trim()
    if (fallbackCode) title = title.replace(new RegExp(`^${escapeRegExp(fallbackCode)}\\s*`, 'i'), '').trim()
    if (fallbackCode && !title) title = $('h3').first().text().replace(fallbackCode, '').trim()
    const cleanTitle = simplify(title)
    if (cleanTitle) result.title = cleanTitle

    const cover =
        $('a.bigImage').first().attr('href') ||
        $('a.bigImage img').first().attr('src') ||
        $('meta[property="og:image"]').attr('content') ||
        ''
    if (cover) result.fanartUrl = absolute(pageUrl, cover)

    const info = $('div.col-md-3.info, .info').first()
    info.children('p').each((_, el) => {
        const $p = $(el)
        const $header = $p.hasClass('header') ? $p : $p.find('.header').first()
        if (!$header.length) return
        const label = $header.text().replace(/[:：\s]/g, '').trim()
        if (!label) return

        if (/類別|类别/.test(label)) {
            // 类别行的 header 是独立 <p>，真正的值为紧跟的下一个 <p>；只取指向 /genre/ 的链接，跳过演员链接
            const scope = $p.nextAll('p').first().length ? $p.nextAll('p').first() : info
            const genres: string[] = []
            scope.find('span.genre a[href*="/genre/"], a[href*="/genre/"]').each((__, link) => {
                const text = simplify($(link).text())
                if (text && !genres.includes(text)) genres.push(text)
            })
            if (genres.length) result.genres = genres
            return
        }
        if (/演員|演员/.test(label)) return // 演员单独从头像墙解析

        const clone = $p.clone()
        clone.find('.header').remove()
        const raw = clone.text().replace(/\s+/g, ' ').replace(/^[:：]\s*/, '').trim()
        if (!raw) return

        if (/識別碼|识别码/.test(label)) {
            result.code = raw
        } else if (/發行日期|发行日期|發售日期/.test(label)) {
            result.releaseDate = normalizeDate(raw)
        } else if (/長度|长度/.test(label)) {
            result.runtime = normalizeRuntime(raw)
        } else if (/導演|导演/.test(label)) {
            result.director = simplify(raw)
        } else if (/製作商|制作商/.test(label)) {
            result.maker = simplify(raw)
        } else if (/發行商|发行商/.test(label)) {
            result.studio = simplify(raw)
        } else if (/系列/.test(label)) {
            result.series = simplify(raw)
        } else if (/評分|评分/.test(label)) {
            const score = /(\d+(?:\.\d+)?)/.exec(raw.replace(/\s+/g, ''))?.[1]
            if (score) result.score = score
        }
    })

    /* ---------- 演员与头像：新版页面 #avatar-waterfall a.avatar-box ---------- */
    const actors: string[] = []
    const actorAvatars: { name: string; avatarUrl?: string }[] = []
    $('#avatar-waterfall a.avatar-box, .star-box a.avatar-box').each((_, el) => {
        const $a = $(el)
        const name = simplify($a.find('span').first().text() || $a.attr('title') || $a.text())
        if (!name || actors.includes(name)) return
        actors.push(name)
        const src = $a.find('img').first().attr('src') || ''
        const avatarUrl = src && !/nowprinting/i.test(src) ? absolute(pageUrl, src) : undefined
        actorAvatars.push({ name, avatarUrl })
    })
    if (!actors.length) {
        info.find('.star-name a, a[href*="/star/"]').each((_, el) => {
            const $a = $(el)
            const name = simplify($a.attr('title') || $a.text())
            if (!name || actors.includes(name)) return
            actors.push(name)
            actorAvatars.push({ name })
        })
    }
    if (actors.length) {
        result.actors = actors
        result.actorAvatars = actorAvatars
    }

    /* ---------- 样品图：新版 #sample-waterfall a.sample-box ---------- */
    const gallery: string[] = []
    const seenGallery = new Set<string>()
    $('#sample-waterfall a.sample-box, a.sample-box').each((_, el) => {
        const href = $(el).attr('href') || ''
        if (!href || !/\.(jpe?g|png|webp)(\?|$)/i.test(href)) return
        const url = absolute(pageUrl, href)
        if (seenGallery.has(url)) return
        seenGallery.add(url)
        gallery.push(url)
    })
    if (gallery.length) result.gallery = gallery.slice(0, 12)

    return Object.keys(result).length ? result : null
}

export async function getMovieInfo(movieInfo: ScrapeInfo, userAgent: string): Promise<void> {
    debug('请求 ' + movieInfo.sourceUrl)
    const headers = {
        referer: movieInfo.searchUrl || movieInfo.sourceUrl,
        'accept-language': 'zh-CN,zh;q=0.9',
        'user-agent': userAgent
    }
    const pageHtml = await fetchPage(movieInfo.sourceUrl as string, headers)
    if (!pageHtml) throw new Error('详情页内容为空')
    if (isChallengePage(pageHtml)) throw new JavbusBlockedError()
    const parsed = parseMovieDetail(pageHtml, movieInfo.sourceUrl as string, movieInfo.code)
    if (!parsed) throw new Error('详情页未解析到影片信息')
    for (const [key, value] of Object.entries(parsed)) {
        if (value === undefined || value === null) continue
        if (typeof value === 'string' && !value.trim()) continue
        if (Array.isArray(value) && !value.length) continue
        Object.assign(movieInfo, { [key]: value })
    }
}
