/**
 * JAVBUS 演员资料抓取。
 * 搜索页 /searchstar/<姓名> → 用户卡片（.avatar-box[href*="/star/"]）→
 * 演员页 /star/<id> 顶部 .avatar-box 里的资料行：
 * 生日 / 身高 / 罩杯 / 胸围 / 腰围 / 臀围 / 出生地 / 爱好 + 头像。
 * 相比 JAVRATE 少了别名、星座、特征与简介，但基础资料齐全且站点一般不需要登录 Cookie。
 */
import * as cheerio from 'cheerio'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, JavbusBlockedError, JavbusHttpError } from './http.ts'
import type { ActorProfile } from '../JAVRATE/actor.ts'

export interface JavbusActorHit {
    url: string
    name: string
}

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())

const siteRoot = (siteUrl: string): string => (siteUrl || 'https://www.javbus.com').replace(/\/+$/, '')

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, `${siteRoot(base)}/`).toString()
    } catch {
        return url
    }
}

const toNumber = (value: unknown): number | null => {
    const num = Number(String(value ?? '').replace(/[^\d.]/g, ''))
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null
}

const normalizeDate = (text: string): string => {
    const match = /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/.exec(text)
    if (!match) return text.replace(/\s+/g, ' ').trim()
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`
}

export const buildActorSearchUrl = (name: string, siteUrl: string): string => `${siteRoot(siteUrl)}/searchstar/${encodeURIComponent(name.trim())}`

/** 解析 /searchstar/<姓名> 的演员结果卡片 */
export function parseActorSearch(html: string, siteUrl: string): JavbusActorHit[] {
    const $ = cheerio.load(html)
    const hits: JavbusActorHit[] = []
    const seen = new Set<string>()
    $('a.avatar-box[href*="/star/"]').each((_, el) => {
        const $a = $(el)
        const url = absolute(siteUrl, $a.attr('href') || '')
        if (!url || seen.has(url)) return
        seen.add(url)
        const name = simplify(
            $a.find('img').attr('title') ||
                $a
                    .find('.photo-info span')
                    .first()
                    .clone()
                    .children('button')
                    .remove()
                    .end()
                    .text() ||
                $a.attr('title') ||
                ''
        )
        if (!name) return
        hits.push({ url, name })
    })
    return hits
}

/** 按名字 / 已知别名挑选最可能的演员结果 */
export function pickActorHit(hits: JavbusActorHit[], names: string[]): JavbusActorHit | null {
    const wanted = [...new Set(names.map(simplify).filter(Boolean))]
    const targets = hits.map((hit) => ({ hit, key: simplify(hit.name) }))
    const exact = targets.find((item) => wanted.includes(item.key))
    if (exact) return exact.hit
    const partial = targets.find((item) => wanted.some((name) => item.key.includes(name) || name.includes(item.key)))
    if (partial) return partial.hit
    return hits.length === 1 ? hits[0] : null
}

/** 解析 /star/<id> 顶部资料卡 */
export function parseActorDetail(html: string, pageUrl: string, requestedName = ''): ActorProfile | null {
    const $ = cheerio.load(html)
    const box = $('a.avatar-box[href*="/star/"], .avatar-box').first()
    if (!box.length) return null
    const name = simplify(box.find('.photo-info span').first().text() || box.find('img').attr('title') || requestedName)
    if (!name) return null

    const values = new Map<string, string>()
    box.find('.photo-info p').each((_, el) => {
        const text = $(el).text().replace(/\s+/g, ' ').trim()
        const match = /^([^:：]+)[:：]\s*(.+)$/.exec(text)
        if (!match) return
        values.set(match[1].replace(/\s+/g, ''), match[2].trim())
    })
    const valueOf = (...labels: string[]): string => labels.map((label) => values.get(label)).find(Boolean) || ''

    const avatar = box.find('img').attr('src') || ''
    const birthdayText = valueOf('生日')
    const featureText = valueOf('特徵', '特征')
    const profile: ActorProfile = {
        name,
        aliases: [],
        birthday: birthdayText ? normalizeDate(birthdayText) : null,
        zodiac: simplify(valueOf('星座')) || null,
        height: toNumber(valueOf('身高')),
        cup: simplify(valueOf('罩杯')) || null,
        bust: toNumber(valueOf('胸圍', '胸围')),
        waist: toNumber(valueOf('腰圍', '腰围')),
        hips: toNumber(valueOf('臀圍', '臀围')),
        birthplace: simplify(valueOf('出生地')) || null,
        hobby: simplify(valueOf('愛好', '爱好')) || null,
        feature: featureText ? featureText.split(/[、,，]/).map(simplify).filter(Boolean).slice(0, 16) : [],
        bio: null,
        avatarUrl: avatar ? absolute(pageUrl, avatar) : null,
        sourceUrl: pageUrl
    }
    const hasAny = Boolean(profile.birthday || profile.height || profile.cup || profile.bust || profile.waist || profile.hips || profile.birthplace || profile.hobby || profile.avatarUrl)
    return hasAny ? profile : null
}

/** 按姓名抓 JAVBUS 演员资料：先主名，找不到再用已知别名，最多试三次 */
export async function fetchActorProfileByName(name: string, siteUrl: string, userAgent: string, knownNames: string[] = []): Promise<ActorProfile | null> {
    const names = [name, ...(knownNames || [])].filter(Boolean)
    const headers = {
        referer: `${siteRoot(siteUrl)}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    for (const keyword of [...new Set(names)].slice(0, 3)) {
        const searchUrl = buildActorSearchUrl(keyword, siteUrl)
        let html: string
        try {
            html = await fetchPage(searchUrl, headers)
        } catch (err) {
            if (err instanceof JavbusHttpError && err.status === 404) continue
            throw err
        }
        if (!html) continue
        if (isChallengePage(html)) throw new JavbusBlockedError()
        const hits = parseActorSearch(html, siteUrl)
        const picked = pickActorHit(hits, names)
        if (!picked) continue

        const pageHtml = await fetchPage(picked.url, { ...headers, referer: searchUrl })
        if (!pageHtml) continue
        if (isChallengePage(pageHtml)) throw new JavbusBlockedError()
        const profile = parseActorDetail(pageHtml, picked.url, name)
        if (!profile) continue
        const keywordKey = simplify(keyword).toLowerCase()
        const targetKey = simplify(picked.name).toLowerCase()
        const by = targetKey === keywordKey ? 'name' : hits.length === 1 ? 'single' : 'alias'
        return { ...profile, match: { hits: hits.length, matchedName: picked.name, by } }
    }
    return null
}
