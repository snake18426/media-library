/**
 * GGJAV 详情解析：
 * 标题 .title_text，封面 .video_cover img，信息块 .video_meta .meta_block
 * （番號 / 類別 / 女優带头像 / 簡介），预览图 .previews img。
 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, GgjavBlockedError } from './http.ts'

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const stripTitleTags = (value: string): string =>
    value.replace(/^(?:\[(?:中文字幕|中字|無碼破解|无码破解|無碼流出|无码流出)\]\s*)+/i, '').trim()

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, base).toString()
    } catch {
        return url
    }
}

export function parseMovieDetail(html: string, pageUrl: string, fallbackCode = ''): Partial<ScrapeInfo> | null {
    const $ = cheerio.load(html)
    const result: Partial<ScrapeInfo> = {}

    let title = simplify($('.title_text').first().text())
    if (fallbackCode) title = title.replace(new RegExp(`^${escapeRegExp(fallbackCode)}\\s*`, 'i'), '').trim()
    title = stripTitleTags(title)
    if (fallbackCode) title = title.replace(new RegExp(`^${escapeRegExp(fallbackCode)}\\s*`, 'i'), '').trim()
    if (title) result.title = title

    const cover = $('.video_cover img').first().attr('src') || $('meta[property="og:image"]').attr('content') || ''
    if (cover) result.fanartUrl = absolute(pageUrl, cover)

    $('.video_meta .meta_block').each((_, block) => {
        const $block = $(block)
        const label = $block.find('.meta_label').first().text().replace(/[:：\s]/g, '').trim()
        if (!label) return
        if (/番號|番号/.test(label)) {
            const code = $block.find('.video_number').first().text().replace(/\s+/g, '').trim()
            if (code) result.code = code
            return
        }
        if (/類別|类别/.test(label)) {
            const genres: string[] = []
            $block.find('.ctg_list a').each((__, el) => {
                const $a = $(el)
                if ($a.hasClass('ctg_tag_primary')) return
                const text = simplify($a.text())
                if (text && !genres.includes(text)) genres.push(text)
            })
            if (genres.length) result.genres = genres
            return
        }
        if (/女優|女优/.test(label)) {
            const actors: string[] = []
            const actorAvatars: { name: string; avatarUrl?: string }[] = []
            $block.find('.model').each((__, el) => {
                const $model = $(el)
                const name = simplify($model.find('.model_name').first().text() || $model.find('a.gray_a').last().text())
                if (!name || actors.includes(name)) return
                actors.push(name)
                const src = $model.find('img').first().attr('src') || ''
                actorAvatars.push({ name, avatarUrl: src && !/no_model/i.test(src) ? absolute(pageUrl, src) : undefined })
            })
            if (actors.length) {
                result.actors = actors
                result.actorAvatars = actorAvatars
            }
            return
        }
        if (/簡介|简介/.test(label)) {
            const plot = simplify($block.find('.video_desc').first().text())
            if (plot) result.plot = plot
        }
    })

    const gallery: string[] = []
    const seen = new Set<string>()
    $('.previews img').each((_, el) => {
        const src = $(el).attr('src') || ''
        if (!src || /no_image/i.test(src)) return
        const url = absolute(pageUrl, src)
        if (seen.has(url)) return
        seen.add(url)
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
    if (isChallengePage(pageHtml)) throw new GgjavBlockedError()
    const parsed = parseMovieDetail(pageHtml, movieInfo.sourceUrl as string, movieInfo.code)
    if (!parsed) throw new Error('详情页未解析到影片信息')
    for (const [key, value] of Object.entries(parsed)) {
        if (value === undefined || value === null) continue
        if (typeof value === 'string' && !value.trim()) continue
        if (Array.isArray(value) && !value.length) continue
        Object.assign(movieInfo, { [key]: value })
    }
}
