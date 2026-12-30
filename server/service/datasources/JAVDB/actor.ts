/**
 * JAVDB 演员资料抓取。
 * 搜索 /search?f=actor&q=<姓名> → #actors .actor-box →
 * 演员页 /actors/<id> 的 .actor-section-name（逗号分隔的别名列表）与头像。
 * JAVDB 演员页不提供生日 / 三围等资料，仅用于改名、补充别名与头像；需要完整资料请选 JAVRATE。
 */
import * as cheerio from 'cheerio'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, isLoginPage, JavdbBlockedError, JavdbLoginError, normalizeJavdbSite } from './http.ts'
import type { ActorProfile } from '../JAVRATE/actor.ts'

export interface JavdbActorHit {
    url: string
    names: string[]
    name: string
}

const simplify = (value: string): string => traditionalToSimplified(String(value || '').replace(/\s+/g, ' ').trim())

const splitNames = (value: string): string[] => [...new Set(String(value || '').split(/[,，]/).map(simplify).filter(Boolean))]

const absolute = (base: string, url?: string): string => {
    if (!url) return ''
    if (/^https?:/i.test(url)) return url
    try {
        return new URL(url, `${normalizeJavdbSite(base)}/`).toString()
    } catch {
        return url
    }
}

export const buildActorSearchUrl = (name: string, siteUrl: string): string =>
    `${normalizeJavdbSite(siteUrl)}/search?q=${encodeURIComponent(name.trim())}&f=actor`

/** 解析演员搜索页 #actors .actor-box */
export function parseActorSearch(html: string, siteUrl: string): JavdbActorHit[] {
    const $ = cheerio.load(html)
    const hits: JavdbActorHit[] = []
    const seen = new Set<string>()
    $('#actors .actor-box a[href*="/actors/"], .actor-box a[href*="/actors/"]').each((_, el) => {
        const $a = $(el)
        const url = absolute(siteUrl, $a.attr('href') || '')
        if (!url || seen.has(url)) return
        seen.add(url)
        const names = splitNames($a.attr('title') || $a.find('strong').text() || '')
        if (!names.length) return
        hits.push({ url, names, name: names[0] })
    })
    return hits
}

export function pickActorHit(hits: JavdbActorHit[], names: string[]): JavdbActorHit | null {
    const wanted = [...new Set(names.map(simplify).filter(Boolean))]
    const exact = hits.find((hit) => hit.names.some((name) => wanted.includes(name)))
    if (exact) return exact
    const partial = hits.find((hit) => hit.names.some((name) => wanted.some((wantedName) => name.includes(wantedName) || wantedName.includes(name))))
    if (partial) return partial
    return hits.length === 1 ? hits[0] : null
}

export function parseActorDetail(html: string, pageUrl: string, requestedName = ''): ActorProfile | null {
    const $ = cheerio.load(html)
    const names = splitNames($('.actor-section-name').first().text())
    if (!names.length) return null
    const requestedKey = simplify(requestedName).toLowerCase()
    const main = names.find((name) => name.toLowerCase() === requestedKey) || names[0]
    const aliases = names.filter((name) => name !== main)

    const style = $('span.avatar').first().attr('style') || ''
    const background = /background-image\s*:\s*url\(['"]?([^'")]+)['"]?\)/i.exec(style)?.[1] || ''
    const img = $('img.avatar').first().attr('src') || ''
    const avatar = background || img

    const profile: ActorProfile = {
        name: main,
        aliases,
        birthday: null,
        zodiac: null,
        height: null,
        cup: null,
        bust: null,
        waist: null,
        hips: null,
        feature: [],
        bio: null,
        avatarUrl: avatar ? absolute(pageUrl, avatar) : null,
        sourceUrl: pageUrl
    }
    return aliases.length || profile.avatarUrl ? profile : null
}

export async function fetchActorProfileByName(name: string, siteUrl: string, userAgent: string, knownNames: string[] = []): Promise<ActorProfile | null> {
    const site = normalizeJavdbSite(siteUrl)
    const names = [name, ...(knownNames || [])].filter(Boolean)
    const headers = {
        referer: `${site}/`,
        'user-agent': userAgent,
        'accept-language': 'zh-CN,zh;q=0.9'
    }
    for (const keyword of [...new Set(names)].slice(0, 3)) {
        const searchUrl = buildActorSearchUrl(keyword, site)
        const html = await fetchPage(searchUrl, headers)
        if (!html) continue
        if (isChallengePage(html)) throw new JavdbBlockedError()
        if (isLoginPage(html)) throw new JavdbLoginError()
        const hits = parseActorSearch(html, site)
        const picked = pickActorHit(hits, names)
        if (!picked) continue
        const pageHtml = await fetchPage(picked.url, { ...headers, referer: searchUrl })
        if (!pageHtml) continue
        if (isChallengePage(pageHtml)) throw new JavdbBlockedError()
        if (isLoginPage(pageHtml)) throw new JavdbLoginError()
        const profile = parseActorDetail(pageHtml, picked.url, name)
        if (!profile) continue
        const keywordKey = simplify(keyword).toLowerCase()
        const by = picked.names.some((item) => item.toLowerCase() === keywordKey) ? 'name' : hits.length === 1 ? 'single' : 'alias'
        return { ...profile, match: { hits: hits.length, matchedName: picked.name, by } }
    }
    return null
}
