/**
 * JAVDB 详情解析（对齐当前 .video-detail / .movie-panel-info 结构）。
 * 字段尽量与 JAVRATE 对齐：标题、番号、日期、时长、导演、片商、系列、评分、
 * 类别、女优（含头像地址）、背景图与剧照。
 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, isLoginPage, JavdbBlockedError, JavdbLoginError } from './http.ts'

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

/** 2021-08-13 / 2021年8月13日 统一成 YYYY-MM-DD */
const normalizeDate = (text: string): string => {
    const match = /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/.exec(text)
    if (!match) return text.replace(/\s+/g, ' ').trim()
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`
}

/** 剧照去重键：把大小图后缀抹掉，避免同一张图重复下载 */
const galleryKey = (url: string): string => url.replace(/(_thumbnail|_l|_s)(?=\.\w+$)/i, '')

/**
 * 解析详情页 HTML；离线单测直接传页面字符串即可。
 * 返回对象只包含解析到的字段，调用方按「有值才覆盖」合并，避免把搜索页兜底字段清空。
 */
export function parseMovieDetail(html: string, pageUrl: string, fallbackCode = ''): Partial<ScrapeInfo> | null {
    const $ = cheerio.load(html)
    const detail = $('.video-detail').first()
    const root = detail.length ? detail : $('body')
    const result: Partial<ScrapeInfo> = {}

    /* ---------- 标题：.current-title 是纯片名；没有时退回 h2.title ---------- */
    let title = root.find('.current-title').first().text()
    if (!title.trim()) {
        const heading = root.find('h2.title').first()
        title = heading.find('strong').last().text() || heading.text()
    }
    let cleanTitle = simplify(title)
    if (fallbackCode) cleanTitle = cleanTitle.replace(new RegExp(`^${escapeRegExp(fallbackCode)}\\s*`, 'i'), '').trim()
    if (cleanTitle) result.title = cleanTitle

    /* ---------- 信息面板：番號 / 日期 / 時長 / 導演 / 片商 / 系列 / 評分 / 類別 / 演員 ---------- */
    root.find('.movie-panel-info > .panel-block').each((_, block) => {
        const $block = $(block)
        const label = $block.find('strong').first().text().replace(/[:：\s]/g, '')
        if (!label) return
        const $value = $block.find('span.value').first()
        if (!$value.length) return

        if (/番號|番号/.test(label)) {
            const code = $value.text().replace(/\s+/g, '').trim()
            if (code) result.code = code
            return
        }
        if (/日期/.test(label)) {
            const date = normalizeDate($value.text())
            if (date) result.releaseDate = date
            return
        }
        if (/時長|时长/.test(label)) {
            const runtime = $value
                .text()
                .replace(/\s+/g, ' ')
                .trim()
                .replace(/分鍾|分鐘|分钟/g, '分钟')
            if (runtime) result.runtime = runtime
            return
        }
        if (/導演|导演/.test(label)) {
            const director = simplify($value.text())
            if (director) result.director = director
            return
        }
        if (/製作商|制作商/.test(label)) {
            const maker = simplify($value.text())
            if (maker) result.maker = maker
            return
        }
        if (/片商|發行商|发行商/.test(label)) {
            const studio = simplify($value.text())
            if (studio) result.studio = studio
            return
        }
        if (/系列/.test(label)) {
            const series = simplify($value.text())
            if (series) result.series = series
            return
        }
        if (/評分|评分/.test(label)) {
            const score = /(\d+(?:\.\d+)?)/.exec($value.text().replace(/\s+/g, ''))?.[1]
            if (score) result.score = score
            return
        }
        if (/類別|类别/.test(label)) {
            const genres: string[] = []
            $value.find('a').each((__, el) => {
                const text = simplify($(el).text())
                if (text && !genres.includes(text)) genres.push(text)
            })
            if (genres.length) result.genres = genres
            return
        }
        if (/演員|演员/.test(label)) {
            const actors: string[] = []
            const actorAvatars: { name: string; avatarUrl?: string }[] = []
            const female = $value.find('a.actor-female')
            const links = female.length ? female : $value.find('a[href*="/actors/"]')
            links.each((__, el) => {
                const $a = $(el)
                const name = simplify($a.attr('title') || $a.text())
                if (!name || actors.includes(name)) return
                actors.push(name)
                const href = $a.attr('href') || ''
                const actorId = /\/actors\/([^/?#]+)/.exec(href)?.[1] || ''
                // 详情页只给演员链接，头像是可预测的静态地址：/avatars/<id 前两位小写>/<id>.jpg
                const avatarUrl = /^[A-Za-z0-9]+$/.test(actorId) ? `https://c0.jdbstatic.com/avatars/${actorId.slice(0, 2).toLowerCase()}/${actorId}.jpg` : undefined
                actorAvatars.push({ name, avatarUrl })
            })
            if (actors.length) {
                result.actors = actors
                result.actorAvatars = actorAvatars
            }
        }
    })

    /* ---------- 背景图 / 封面 ---------- */
    const cover =
        root.find('img.video-cover').first().attr('src') ||
        $('img.video-cover').first().attr('src') ||
        $('meta[property="og:image"]').attr('content') ||
        $('meta[name="twitter:image"]').attr('content') ||
        ''
    if (cover) result.fanartUrl = absolute(pageUrl, cover)

    /* ---------- 剧照：页面直接给 _l 大图，取不到时把 _s_ 小图升级成 _l_ ---------- */
    const gallery: string[] = []
    const seenGallery = new Set<string>()
    // 剧照区在部分页面结构里位于 .video-detail 之外，直接整页找
    $('.preview-images a.tile-item, .tile-images.preview-images a.tile-item').each((_, el) => {
        const $a = $(el)
        const href = $a.attr('href') || $a.find('img').attr('src') || ''
        if (!href || /\/v\//.test(href)) return
        if (!/\.(jpe?g|png|webp)(\?|$)/i.test(href)) return
        const url = absolute(pageUrl, href).replace(/_s_(\d+)\.(jpe?g|png|webp)/i, '_l_$1.$2')
        const key = galleryKey(url)
        if (seenGallery.has(key)) return
        seenGallery.add(key)
        gallery.push(url)
    })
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
    if (isChallengePage(pageHtml)) throw new JavdbBlockedError()
    if (isLoginPage(pageHtml)) throw new JavdbLoginError()

    const parsed = parseMovieDetail(pageHtml, movieInfo.sourceUrl as string, movieInfo.code)
    if (!parsed) throw new Error('详情页未解析到影片信息')
    for (const [key, value] of Object.entries(parsed)) {
        if (value === undefined || value === null) continue
        if (typeof value === 'string' && !value.trim()) continue
        if (Array.isArray(value) && !value.length) continue
        Object.assign(movieInfo, { [key]: value })
    }
}
