/** 多源元数据合并：按用户配置的源顺序与字段来源取值，数组去重合并。 */
import { normalizeFieldSourceList } from '../../../types.ts'

const textFields = ['code', 'title', 'plot', 'series', 'studio', 'maker', 'director', 'releaseDate', 'runtime', 'score', 'sourceUrl', 'fanartUrl', 'posterUrl'] as const
const arrayFields = ['actors', 'genres'] as const

interface ScrapeResult {
    source: string
    data: ScrapeInfo
}

/** 合并策略：源顺序 + 字段级来源多选（单个类型：有码或无码各自的字段来源） */
export interface MergeStrategy {
    /** 源优先级，靠前的先被采用 */
    order?: SiteKey[]
    /** 指定某字段可用的源；空 / 未配置表示全部源，非空表示只从这些源取该字段 */
    fields?: FieldSourceMap
}

const hasValue = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.length > 0
    if (typeof value === 'string') return value.trim().length > 0
    return value !== undefined && value !== null && value !== ''
}

/** 按策略顺序排序抓取结果，未列出的源排在最后 */
function sortByOrder(results: ScrapeResult[], order?: SiteKey[]): ScrapeResult[] {
    if (!order?.length) return results
    const rank = (source: string): number => {
        const index = order.indexOf(source as SiteKey)
        return index === -1 ? order.length : index
    }
    return [...results].sort((a, b) => rank(a.source) - rank(b.source))
}

/** 取某字段允许的数据源集合；空集合表示不限制（全部源） */
const allowedSourceSet = (field?: string, fields?: FieldSourceMap): Set<string> | null => {
    const list = normalizeFieldSourceList(fields?.[field])
    return list.length ? new Set(list) : null
}

/** 为某字段挑选来源：仅在允许的源里按顺序取第一个非空值（支持排除指定源） */
function pickFrom(results: ScrapeResult[], field: string, fields?: FieldSourceMap): unknown {
    const allowed = allowedSourceSet(field, fields)
    const matched = results.find(({ source, data }) => (!allowed || allowed.has(source)) && hasValue(data[field as keyof ScrapeInfo]))
    return matched?.data[field as keyof ScrapeInfo]
}

/**
 * 按数据源优先级合并多源采集结果。
 * 文本字段逐个取值（支持字段级来源覆盖）；数组字段按顺序合并去重；记录实际提供数据的来源。
 */
export function mergeMovieInfo(results: ScrapeResult[], strategy: MergeStrategy = {}): ScrapeInfo | null {
    const validResults = results.filter(({ data }) => data && hasValue(data.title))
    if (!validResults.length) return null

    const ordered = sortByOrder(validResults, strategy.order)
    const mergedResult: Record<string, unknown> = { source: extractSources(ordered) }

    for (const field of textFields) {
        const value = pickFrom(ordered, field, strategy.fields)
        if (hasValue(value)) mergedResult[field] = value
    }

    for (const field of arrayFields) {
        const mergedValue: string[] = []
        // 只合并允许的来源；未配置时合并全部源
        const allowed = allowedSourceSet(field, strategy.fields)
        for (const { source, data } of ordered) {
            if (allowed && !allowed.has(source)) continue
            const value = data[field as keyof ScrapeInfo]
            if (!Array.isArray(value)) continue
            for (const item of value) {
                if (hasValue(item) && !mergedValue.includes(item)) mergedValue.push(item)
            }
        }
        if (mergedValue.length) mergedResult[field] = mergedValue
    }

    /* ---------- 附加图片：剧照与女优头像也要跨源合并，否则多源模式会在合并阶段被丢掉 ---------- */
    const gallery: string[] = []
    const seenGallery = new Set<string>()
    const actorAvatars = new Map<string, { name: string; avatarUrl?: string }>()
    for (const { data } of ordered) {
        for (const url of data.gallery || []) {
            const value = typeof url === 'string' ? url.trim() : ''
            if (!value || seenGallery.has(value)) continue
            seenGallery.add(value)
            gallery.push(value)
        }
        for (const actor of data.actorAvatars || []) {
            const name = String(actor?.name || '').trim()
            if (!name) continue
            const avatarUrl = actor.avatarUrl ? String(actor.avatarUrl).trim() || undefined : undefined
            const existing = actorAvatars.get(name)
            if (!existing) actorAvatars.set(name, { name, avatarUrl })
            else if (!existing.avatarUrl && avatarUrl) existing.avatarUrl = avatarUrl
        }
    }
    if (gallery.length) mergedResult.gallery = gallery.slice(0, 12)
    if (actorAvatars.size) mergedResult.actorAvatars = [...actorAvatars.values()]

    return mergedResult as ScrapeInfo
}

function extractSources(validResults: ScrapeResult[]): string[] {
    return validResults.map(({ source }) => source).filter(Boolean)
}
