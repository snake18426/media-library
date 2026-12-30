/**
 * JAVRATE 详情解析。
 * 站点用 Bootstrap 类名：主容器 .movie-detail-main，字段行 .info-row（.info-label / .info-value），
 * 标签 .keyword-tag-link，剧照 .movie-swiper-item img，女优 .actor-swiper a + 头像 img。
 * 抓下来的标题 / 剧情 / 标签 / 演员名统一转简体。
 */
import * as cheerio from 'cheerio'
import { debug } from '../../../utils/logger.ts'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage } from './http.ts'

const absolute = (siteUrl: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    return siteUrl.replace(/\/$/, '') + (url.startsWith('/') ? url : `/${url}`)
}

/**
 * 剧照去重：站点会把同一张图的缩略版（_thumbnail / _s）和原版混在一起，
 * 抹掉大小图后缀做去重键；小图是否升级成 _l 大图由下载阶段决定（见 8.extras）。
 */
const galleryKey = (url: string): string => url.replace(/(_thumbnail|_l|_s)(?=\.\w+$)/i, '')

/** 2023年12月13日 → 2023-12-13 */
const normalizeDate = (text: string): string => {
    const match = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(text)
    if (!match) return text.trim()
    return `${match[1]}-${String(match[2]).padStart(2, '0')}-${String(match[3]).padStart(2, '0')}`
}

export async function getMovieInfo(movieInfo: ScrapeInfo, userAgent: string): Promise<void> {
    debug('请求 ' + movieInfo.sourceUrl)
    const headers = {
        referer: movieInfo.searchUrl || movieInfo.sourceUrl,
        'user-agent': userAgent
    }
    const pageHtml = await fetchPage(movieInfo.sourceUrl as string, headers)
    if (!pageHtml) throw new Error('详情页内容为空')
    if (isChallengePage(pageHtml)) throw new Error('JAVRATE 被 Cloudflare 拦截，请在服务器上安装 curl 后重试')

    const $ = cheerio.load(pageHtml)
    // 统一成 Cheerio<Element>：$.root() 是 Document 类型，和 find 的签名不兼容
    const main = $('.movie-detail-main').length ? $('.movie-detail-main').first() : $('body')
    const siteUrl = new URL(movieInfo.sourceUrl as string).origin

    /* ---------- 标题：h1 里是「番号 + 片名」，尾部常带「無碼破解 / 中文字幕」版本标记 ---------- */
    const heading = (main.find('h1').first().length ? main.find('h1').first() : $('h1').first()).text().replace(/\s+/g, ' ').trim()
    let title = heading
    if (movieInfo.code) {
        const pattern = new RegExp(`^${movieInfo.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i')
        title = title.replace(pattern, '')
    }
    // 站点专用清洗：版本标记剔除 + 转简体 + 压掉剔除后残留的多余空格
    movieInfo.title = traditionalToSimplified(title)
        .replace(/『無碼破解』|『无码破解』|『中文字幕』/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim()

    /* ---------- 字段行：番号 / 厂商 / 发行日期 / 剧情 ---------- */
    main.find('.info-row').each((_, row) => {
        const $row = $(row)
        const label = $row.find('.info-label').first().text().replace(/\s+/g, '')
        const value = $row.find('.info-value').first()
        const raw = (value.length ? value.text() : $row.text()).replace(/\s+/g, ' ').trim()
        // 没有 .info-value 的行（如出品廠商）整行都是文本，先把标签前缀切掉
        const text = (label ? raw.replace(label, '').trim() : raw)
        if (!text || !label) return
        if (/番號|番号/.test(label)) {
            const code = text.replace(/[^0-9A-Za-z-]/g, '').toUpperCase()
            if (code) movieInfo.code = code
        } else if (/廠商|厂商|發行商|发行商/.test(label)) {
            movieInfo.studio = traditionalToSimplified(text.replace(/\s*\d+部$/, '').trim())
        } else if (/發片日期|发行日期|發行日期/.test(label)) {
            movieInfo.releaseDate = normalizeDate(text)
        } else if (/劇情|剧情/.test(label)) {
            // 转成简体后前缀也变了（綫→线），所以清洗放在转换之后，两种写法都兜住；
            // 站点会把「展開全文 ▾」折叠按钮一起抓进来，一并剔除
            movieInfo.plot = traditionalToSimplified(text)
                .replace(/无码破解|中文字幕|无码破解·中文字幕/g, '')
                .replace(/^【在[线綫]观看?】\S*\s*/, '')
                .replace(/\s*展开全文\s*[▾∨✕]?\s*$/, '')
                .trim()
        }
    })

    /* ---------- 标签 ---------- */
    const genres: string[] = []
    main.find('a.keyword-tag-link').each((_, el) => {
        const text = traditionalToSimplified($(el).text().replace(/^#/, '').trim())
        if (text && !genres.includes(text)) genres.push(text)
    })
    if (genres.length) movieInfo.genres = genres

    /* ---------- 女优：名字在 title 属性，头像在 img ---------- */
    const actors: string[] = []
    const actorAvatars: { name: string; avatarUrl?: string }[] = []
    $('.actor-swiper a[href*="/actor/detail/"]').each((_, el) => {
        const $a = $(el)
        const name = traditionalToSimplified(($a.attr('title') || $a.text() || '').replace(/\s+/g, ' ').trim())
        if (!name || actors.includes(name)) return
        actors.push(name)
        const avatar = $a.find('img').attr('src') || ''
        actorAvatars.push({ name, avatarUrl: avatar ? absolute(siteUrl, avatar) : undefined })
    })
    if (actors.length) {
        movieInfo.actors = actors
        movieInfo.actorAvatars = actorAvatars
    }

    /* ---------- 评分：.movie-score-badge 里是「9.2」这类数字 ---------- */
    const scoreText = main.find('.movie-score-badge').first().text().replace(/\s+/g, '')
    const scoreMatch = /(\d+(?:\.\d+)?)/.exec(scoreText)
    if (scoreMatch) movieInfo.score = scoreMatch[1]

    /* ---------- 封面 / 背景 ---------- */
    const cover = $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content')
    if (cover) movieInfo.fanartUrl = absolute(siteUrl, cover)

    /* ---------- 剧照：小图也收进来，去重后交给下载阶段优先换 _l 大图 ---------- */
    const gallery: string[] = []
    const seenGallery = new Set<string>()
    $('.movie-swiper-item img').each((_, el) => {
        const src = $(el).attr('src') || ''
        if (!src) return
        const url = absolute(siteUrl, src)
        const key = galleryKey(url)
        if (seenGallery.has(key)) return
        seenGallery.add(key)
        gallery.push(url)
    })
    if (gallery.length) movieInfo.gallery = gallery.slice(0, 12)
}
