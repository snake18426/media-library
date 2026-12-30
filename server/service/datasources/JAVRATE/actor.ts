/**
 * JAVRATE 演员资料抓取。
 *
 * 站点有专门的演员搜索页：/actor/list/<姓名> → 结果里挑出对应的人 →
 * /actor/detail/<uuid>.html 的演员页，能拿到头像、别名、生日、星座、身高、三围、罩杯、特征与简介。
 * 只走这条姓名路径，不再借作品页兜底。
 *
 * 解析拆成纯函数（parseActorSearch / pickActorHit / parseActorDetail），网络请求在外层，
 * 单测可以用离线 HTML 直接验证选择器，不用连站点。
 */
import * as cheerio from 'cheerio'
import { traditionalToSimplified } from '../../../libs/chineseConvert.ts'
import { fetchPage, isChallengePage, JavrateBlockedError } from './http.ts'

export interface ActorProfile {
    name: string
    aliases: string[]
    birthday: string | null
    /** 星座，例如「金牛座」 */
    zodiac: string | null
    height: number | null
    cup: string | null
    bust: number | null
    waist: number | null
    hips: number | null
    /** 出生地 / 爱好（部分源才有，例如 JAVBUS） */
    birthplace?: string | null
    hobby?: string | null
    /** 特征标签：美人 / 美乳 / 肤白… */
    feature: string[]
    /** 简介：资料页的人物介绍 */
    bio: string | null
    avatarUrl: string | null
    sourceUrl: string
    /** 这次是怎么匹配上的：站点搜到几条、按名字还是按别名命中 */
    match?: {
        hits: number
        matchedName: string
        by: 'name' | 'alias' | 'single'
    }
}

/** 搜索结果里的一条演员链接 */
export interface ActorSearchHit {
    url: string
    /** 结果卡片上的名字（站点是繁体） */
    name: string
}

/** 简介最多留这么长，避免把整段百科灌进数据库 */
const MAX_BIO = 800
/** 特征标签最多个数 */
const MAX_FEATURE = 16

const toNumber = (value: unknown): number | null => {
    const text = String(value ?? '').replace(/[^\d.]/g, '')
    const num = Number(text)
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null
}

const simplify = (value: string): string => traditionalToSimplified((value || '').trim())

/**
 * 封面图默认给的是 _thumbnail（400×533，约 7KB），同目录还有 _s（800×1067）可用。
 * 头像在演员页要放大显示，能升级就升级；下载失败时 enrich 会退回 thumbnail 再试一次。
 */
const upgradeAvatar = (url: string | null): string | null => (url && /_thumbnail\.webp$/i.test(url) ? url.replace(/_thumbnail\.webp$/i, '_s.webp') : url)

/** 折叠空白 */
const plain = (value: string | undefined | null): string => (value || '').replace(/\s+/g, ' ').trim()

/** 统一成「无尾斜杠 + 带 www」的站点根地址：只有 www 能过 Cloudflare，配置里的裸域要纠正过来 */
const siteRoot = (siteUrl: string): string =>
    (siteUrl || 'https://www.javrate.com')
        .replace(/\/+$/, '')
        .replace(/^https?:\/\/javrate\.com/i, 'https://www.javrate.com')

/** 相对链接补全成绝对地址 */
const absolute = (href: string, siteUrl: string): string => (href.startsWith('http') ? href : siteRoot(siteUrl) + (href.startsWith('/') ? '' : '/') + href)

/** JSON-LD 的 image 可能是字符串、字符串数组或带 url 的对象 */
const pickImage = (value: unknown): string | null => {
    if (typeof value === 'string') return value.trim() || null
    if (Array.isArray(value)) {
        for (const item of value) {
            const hit = pickImage(item)
            if (hit) return hit
        }
        return null
    }
    if (value && typeof value === 'object' && 'url' in value) return pickImage((value as { url: unknown }).url)
    return null
}

/**
 * 解析演员搜索结果页。
 * 只认卡片里的链接：页面上还有「推荐演员」等其他 /actor/detail/ 链接，全收会把无关的人带进来。
 */
export function parseActorSearch(html: string, siteUrl = 'https://www.javrate.com'): ActorSearchHit[] {
    const $ = cheerio.load(html)
    const hits: ActorSearchHit[] = []
    const push = (href: string, name: string): void => {
        if (!href) return
        const url = absolute(href, siteUrl)
        if (hits.some((hit) => hit.url === url)) return
        hits.push({ url, name: plain(name) })
    }

    $('.actor-card a[href*="/actor/detail/"], a.actress-card-link[href*="/actor/detail/"]').each((_, el) => {
        const $el = $(el)
        push($el.attr('href') || '', $el.attr('data-actress-name') || $el.attr('title') || $el.text())
    })

    // 结构改版兜底：整页找不到卡片时再放宽到所有演员详情链接
    if (!hits.length) {
        $('a[href*="/actor/detail/"]').each((_, el) => {
            const $el = $(el)
            push($el.attr('href') || '', $el.attr('title') || $el.text())
        })
    }
    return hits
}

/**
 * 在搜索结果里挑最可能是本人的一条：
 * 1) 名字或已知别名完全一致（简体/繁体都算）
 * 2) 名字互相包含
 * 3) 只有一个结果时直接用（应对译名差异）
 */
export function pickActorHit(hits: ActorSearchHit[], names: string[]): ActorSearchHit | null {
    const wanted = [...new Set(names.map(simplify).filter(Boolean))]
    const targets = hits.map((hit) => ({ hit, key: simplify(hit.name) }))
    const exact = targets.find((item) => wanted.includes(item.key))
    if (exact) return exact.hit
    const partial = targets.find((item) => wanted.some((name) => item.key.includes(name) || name.includes(item.key)))
    if (partial) return partial.hit
    return hits.length === 1 ? hits[0] : null
}

/**
 * 解析演员详情页。
 * 数据来源按可信度排序：JSON-LD（结构化）→ 资料行（h3 标签 + h4 值）→ 特征标签 → 简介块。
 */
export function parseActorDetail(html: string, pageUrl: string, requestedName = ''): ActorProfile | null {
    const $ = cheerio.load(html)

    let json: Record<string, unknown> = {}
    const raw = $('script[type="application/ld+json"]').first().html()
    if (raw) {
        try {
            json = JSON.parse(raw) as Record<string, unknown>
        } catch {
            json = {}
        }
    }

    /* ---------- 资料行：h3 是标签（带冒号），h4 是值；特征行里是关键词链接 ---------- */
    const rows = new Map<string, { value: string; feature: string[] }>()
    $('.actor-info-box .row').each((_, el) => {
        const $row = $(el)
        const label = plain($row.find('h3').first().text()).replace(/[:：]\s*$/, '')
        if (!label) return
        const value = plain($row.find('h4').first().text())
        const feature: string[] = []
        $row.find('a.actor-keyword-link').each((__, link) => {
            const text = plain($(link).text())
            if (text) feature.push(text)
        })
        rows.set(label, { value, feature })
    })
    const row = (label: string): string => rows.get(label)?.value || ''
    /** 同一字段可能有几种写法，按顺序取第一个有值的 */
    const rowAny = (...labels: string[]): string => labels.map(row).find(Boolean) || ''

    const props = new Map<string, string>()
    const additional = json.additionalProperty
    if (Array.isArray(additional)) {
        for (const entry of additional as { name?: string; value?: string }[]) {
            if (entry?.name) props.set(String(entry.name), String(entry.value ?? ''))
        }
    }
    const prop = (...names: string[]): string => names.map((name) => props.get(name)).find(Boolean) || ''

    /* ---------- 三围：可能分三行，也可能挤在一行「胸 85 腰 60 臀 88」 ---------- */
    const measureText = rowAny('三圍', '三围')
    const triple = measureText.match(/\d+/g) || []
    const bust = toNumber(prop('胸圍', '胸围')) ?? toNumber(rowAny('胸圍', '胸围')) ?? toNumber(triple[0])
    const waist = toNumber(prop('腰圍', '腰围')) ?? toNumber(rowAny('腰圍', '腰围')) ?? toNumber(triple[1])
    const hips = toNumber(prop('臀圍', '臀围')) ?? toNumber(rowAny('臀圍', '臀围')) ?? toNumber(triple[2])

    /* ---------- 名字与别名 ---------- */
    const pageName = plain(String(json.name || '')) || plain($('h1').first().text()) || requestedName
    const alternate = json.alternateName
    const aliasSource = Array.isArray(alternate) ? alternate.map(String) : typeof alternate === 'string' ? [alternate] : []
    const mainName = simplify(pageName)
    /*
     * 别名去重按「转简体后的写法」做键：JSON-LD 里同一人常有简繁两套（藤原遼子 / 藤原辽子），
     * 只按原字符串去重会留下两条。保留站点给的原始写法，只是不再重复。
     */
    const aliasMap = new Map<string, string>()
    for (const raw of [...aliasSource, pageName]) {
        const key = simplify(raw)
        if (!key || key === mainName || aliasMap.has(key)) continue
        aliasMap.set(key, raw.trim())
    }
    const aliases = [...aliasMap.values()]

    /* ---------- 特征标签 ---------- */
    const featureRow = rows.get('特徵') || rows.get('特征')
    const feature = [...new Set((featureRow?.feature || []).map(simplify).filter(Boolean))].slice(0, MAX_FEATURE)

    /* ---------- 简介 ---------- */
    const bioText = plain(String(json.description || '')) || plain($('.actor-description-toggle').first().text())

    /* 生日：JSON-LD 是 ISO，页面上是「1992年5月9日」，两种都归一成 ISO */
    const isoBirthday = typeof json.birthDate === 'string' ? plain(json.birthDate) : ''
    const birthdayText = rowAny('生日')
    const dateMatch = birthdayText.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
    const birthday = isoBirthday || (dateMatch ? `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')}` : '')
    /*
     * 头像只认资料页左侧的封面图（img.actor-header-cover）。
     * JSON-LD 的 image 指向的是作品截图/背景，不是人像，放到最后兜底。
     */
    const avatarUrl = upgradeAvatar(
        $('img.actor-header-cover').attr('src') ||
            $('.actor-header-cover-link img').attr('src') ||
            $('meta[property="og:image"]').attr('content') ||
            pickImage(json.image) ||
            null
    )

    const profile: ActorProfile = {
        // 站点页面与别名都是繁体，统一转简体再入库（与全站其他地方一致）
        name: mainName || simplify(requestedName),
        aliases,
        birthday: birthday || null,
        zodiac: simplify(rowAny('星座')) || null,
        height: toNumber(json.height) ?? toNumber(prop('身長', '身高')) ?? toNumber(rowAny('身長', '身高')),
        cup: prop('罩杯') || rowAny('罩杯') || null,
        bust,
        waist,
        hips,
        birthplace: simplify(rowAny('出生地')) || null,
        hobby: simplify(rowAny('愛好', '爱好')) || null,
        feature,
        bio: bioText ? simplify(bioText).slice(0, MAX_BIO) : null,
        avatarUrl,
        sourceUrl: pageUrl
    }

    // 一条资料都没解析到，多半是页面结构变了或被换成了挑战页
    const hasAny = Boolean(profile.birthday || profile.zodiac || profile.height || profile.cup || profile.bio || profile.bust || profile.avatarUrl || profile.aliases.length)
    return hasAny ? profile : null
}

/** 搜演员用的分类路径：/search/女優/<姓名> */
const ACTRESS_CATEGORY = encodeURIComponent('女優')

/**
 * 演员搜索页地址：/search/女優/<URL 编码的姓名>。
 * 这个结果页给的名字已经是简体，和详情页转出来的写法一致。
 */
export const actorSearchUrl = (name: string, siteUrl: string): string => `${siteRoot(siteUrl)}/search/${ACTRESS_CATEGORY}/${encodeURIComponent(name.trim())}`

/** 搜索一次并挑人，返回地址与命中情况；找不到返回 null */
export async function findActorMatch(
    name: string,
    siteUrl: string,
    userAgent: string,
    knownNames: string[] = []
): Promise<{ url: string; hits: number; matchedName: string; by: 'name' | 'alias' | 'single' } | null> {
    if (!name.trim()) return null
    const searchUrl = actorSearchUrl(name, siteUrl)
    const html = await fetchPage(searchUrl, { referer: siteRoot(siteUrl), 'user-agent': userAgent })
    if (isChallengePage(html)) throw new JavrateBlockedError()
    if (!html) return null

    const hits = parseActorSearch(html, siteUrl)
    if (!hits.length) return null
    const picked = pickActorHit(hits, [name, ...knownNames])
    if (!picked) return null

    const keyword = simplify(name).toLowerCase()
    const target = simplify(picked.name).toLowerCase()
    const by = target === keyword ? 'name' : hits.length === 1 ? 'single' : 'alias'
    return { url: picked.url, hits: hits.length, matchedName: picked.name, by }
}

/** 只要地址的简化版 */
export async function findActorPageByName(name: string, siteUrl: string, userAgent: string, knownNames: string[] = []): Promise<string | null> {
    return (await findActorMatch(name, siteUrl, userAgent, knownNames))?.url || null
}

/** 拿一个详情页并解析成资料；请求或解析失败返回 null */
async function readActorPage(pageUrl: string, siteUrl: string, userAgent: string, name: string): Promise<ActorProfile | null> {
    const html = await fetchPage(pageUrl, { referer: siteRoot(siteUrl), 'user-agent': userAgent })
    if (isChallengePage(html)) throw new JavrateBlockedError()
    if (!html) return null
    return parseActorDetail(html, pageUrl, name)
}

/**
 * 按姓名抓资料：先用主名搜，搜不到再用已知别名试（最多三次，别把站点惹毛）。
 * 这条路不依赖库里有没有这位演员的作品。
 */
export async function fetchActorProfileByName(name: string, siteUrl: string, userAgent: string, knownNames: string[] = []): Promise<ActorProfile | null> {
    const names = [name, ...(knownNames || [])].filter(Boolean)
    for (const keyword of [...new Set(names)].slice(0, 3)) {
        const hit = await findActorMatch(keyword, siteUrl, userAgent, names)
        if (!hit) continue
        const profile = await readActorPage(hit.url, siteUrl, userAgent, name)
        if (profile) return { ...profile, match: { hits: hit.hits, matchedName: hit.matchedName, by: hit.by } }
    }
    return null
}
