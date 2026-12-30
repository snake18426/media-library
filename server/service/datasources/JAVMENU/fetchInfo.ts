/**
 * JAVMENU 详情解析：
 * 标题 h1 strong，影片资料 .left-wrapper .card-body（番号 / 时长 / 导演 / 类别 / 女优），
 * 封面 og:image，预览图 .tile-item。
 * 注意：JAVMENU 的「发佈于」/ meta description 日期不可靠，不解析 releaseDate。
 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, JavmenuBlockedError } from './http.ts'

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const normalizeRuntime = (text: string): string => {
    const cleaned = text.replace(/\s+/g, ' ').trim()
    const number = /(\d+)/.exec(cleaned)?.[1]
    return number ? `${number}分钟` : cleaned.replace(/分鐘|分鍾/g, '分钟')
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

export function parseMovieDetail(html: string, pageUrl: string, fallbackCode = ''): Partial<ScrapeInfo> | null {
    const $ = cheerio.load(html)
    const result: Partial<ScrapeInfo> = {}
    const description = $('meta[name="description"]').attr('content') || ''

    /* ---------- 标题：h1 里是「番号 + 片名 + 免费AV在线看」 ---------- */
    let title = simplify($('h1 strong').first().text() || $('h1').first().text())
    title = title.replace(/\s*免费AV在线看\s*$/i, '').trim()
    if (fallbackCode) title = title.replace(new RegExp(`^${escapeRegExp(fallbackCode)}\\s*`, 'i'), '').trim()
    if (title) result.title = title

    /* ---------- 番号：.code 里的「番号: FSDSS-377」 ---------- */
    const codeText = $('.code').first().text().replace(/^[^:：]*[:：]/, '').replace(/\s+/g, '').trim()
    if (codeText) result.code = codeText
    else if (fallbackCode) result.code = fallbackCode

    const cover = $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content') || ''
    if (cover) result.fanartUrl = absolute(pageUrl, cover)

    /* ---------- 影片资料行：按标签找值（跳过日期） ---------- */
    $('.left-wrapper .card-body .d-flex').each((_, row) => {
        const $row = $(row)
        const label = $row.find('span').first().text().replace(/[:：\s]/g, '').trim()
        if (!label) return
        const links = $row
            .find('a')
            .map((__, link) => simplify($(link).text()))
            .get()
            .filter(Boolean)
        if (/番號|番号/.test(label)) {
            if (!result.code) result.code = $row.text().replace(/^[^:：]*[:：]/, '').replace(/\s+/g, '').trim()
        } else if (/時長|时长/.test(label)) {
            const runtime = normalizeRuntime($row.find('span').last().text() || $row.text().replace(label, ''))
            if (runtime) result.runtime = runtime
        } else if (/導演|导演/.test(label)) {
            const director = links[0] || $row.text().replace(label, '').replace(/^[:：]/, '').trim()
            if (director) result.director = simplify(director)
        } else if (/類別|类别/.test(label)) {
            const genres = [...new Set($row.find('a.genre, a[href*="/genre/"]').map((__, el) => simplify($(el).text())).get().filter(Boolean))]
            if (genres.length) result.genres = genres
        } else if (/女優|女优|演員|演员/.test(label)) {
            const actors = [...new Set($row.find('a.actress, a[href*="/actor/"]').map((__, el) => simplify($(el).text())).get().filter(Boolean))]
            if (actors.length) result.actors = actors
        } else if (/製作商|制作商|片商|廠商|厂商/.test(label)) {
            const maker = links[0] || $row.text().replace(label, '').replace(/^[:：]/, '').trim()
            if (maker) result.maker = simplify(maker)
        } else if (/發行商|发行商/.test(label)) {
            const studio = links[0] || $row.text().replace(label, '').replace(/^[:：]/, '').trim()
            if (studio) result.studio = simplify(studio)
        } else if (/系列/.test(label)) {
            const series = links[0] || $row.text().replace(label, '').replace(/^[:：]/, '').trim()
            if (series) result.series = simplify(series)
        } else if (/評分|评分/.test(label)) {
            const score = /(\d+(?:\.\d+)?)/.exec($row.text().replace(/\s+/g, ''))?.[1]
            if (score) result.score = score
        }
    })

    /* ---------- meta description 兜底：演员 / 类别 / 时长（不取日期） ---------- */
    if (description) {
        if (!result.runtime) {
            const runtime = /影片时长(\d+)分钟/.exec(description)?.[1]
            if (runtime) result.runtime = `${runtime}分钟`
        }
        if (!result.actors?.length) {
            const actorsText = /主演女优是([^，,]+)/.exec(description)?.[1] || ''
            const actors = actorsText
                .split(/[、,，]/)
                .map(simplify)
                .filter(Boolean)
            if (actors.length) result.actors = [...new Set(actors)]
        }
        if (!result.genres?.length) {
            const genresText = /主题为([^。]+)/.exec(description)?.[1] || ''
            const genres = genresText
                .split(/[、,，]/)
                .map(simplify)
                .filter(Boolean)
            if (genres.length) result.genres = [...new Set(genres)]
        }
    }

    /* ---------- 预览图：.tile-item 的 href 就是 _l 大图 ---------- */
    const gallery: string[] = []
    const seenGallery = new Set<string>()
    $('a.tile-item[href]').each((_, el) => {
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
        referer: movieInfo.searchUrl || 'https://javmenu.com/zh/',
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
    }
    const pageHtml = await fetchPage(movieInfo.sourceUrl as string, headers)
    if (!pageHtml) throw new Error('详情页内容为空')
    if (isChallengePage(pageHtml)) throw new JavmenuBlockedError()
    const parsed = parseMovieDetail(pageHtml, movieInfo.sourceUrl as string, movieInfo.code)
    if (!parsed) throw new Error('详情页未解析到影片信息')
    for (const [key, value] of Object.entries(parsed)) {
        if (value === undefined || value === null) continue
        if (typeof value === 'string' && !value.trim()) continue
        if (Array.isArray(value) && !value.length) continue
        Object.assign(movieInfo, { [key]: value })
    }
}
