/** 补全「要不要人工确认」的判定（纯函数）。 */
import { describe, expect, it } from 'bun:test'
import { ambiguity } from '../server/service/actor/enrich.ts'
import type { ActorRow } from '../server/db/actors.ts'
import type { ActorProfile } from '../server/service/datasources/JAVRATE/actor.ts'

const row = (over: Partial<ActorRow> = {}): ActorRow => ({
    id: 1,
    name: '森泽佳奈',
    aliases: [],
    avatar: null,
    birthday: null,
    height: null,
    cup: null,
    bust: null,
    waist: null,
    hips: null,
    birthplace: null,
    hobby: null,
    debut: null,
    zodiac: null,
    feature: [],
    bio: null,
    distinct: false,
    note: null,
    updatedAt: 0,
    ...over
})

const profile = (over: Partial<ActorProfile> = {}): ActorProfile => ({
    name: '森泽佳奈',
    aliases: [],
    birthday: '1992-05-09',
    zodiac: '金牛座',
    height: 160,
    cup: 'E',
    bust: 85,
    waist: 60,
    hips: 88,
    feature: ['美人'],
    bio: '简介',
    avatarUrl: 'https://x/a.webp',
    sourceUrl: 'https://x/p',
    match: { hits: 1, matchedName: '森泽佳奈', by: 'name' },
    ...over
})

describe('ambiguity', () => {
    it('名字一致、唯一结果 → 直接应用，不打扰', () => {
        expect(ambiguity(row(), profile())).toEqual([])
    })

    it('站点有多条结果时要确认，并说明匹配到谁', () => {
        const warnings = ambiguity(row(), profile({ match: { hits: 3, matchedName: '森澤佳奈', by: 'single' } }))
        expect(warnings.some((w) => w.includes('3 条') && w.includes('森澤佳奈'))).toBe(true)
    })

    it('主名写法不同不拦：那是站点给的规范写法，直接改名应用', () => {
        expect(ambiguity(row({ name: '桃谷エリカ' }), profile({ name: '桃谷绘里香' }))).toEqual([])
    })

    it('站点这一页其实是库里另一位演员的，要确认（拆出来的档案常遇到）', () => {
        const split = row({ id: 5, name: '森泽佳奈（副档）' })
        const other = row({ id: 651, name: '森泽佳奈' })
        const warnings = ambiguity(split, profile(), [split, other])
        expect(warnings.some((w) => w.includes('另一位演员'))).toBe(true)
    })

    it('人工标记的独立档案要确认', () => {
        const warnings = ambiguity(row({ distinct: true }), profile(), [row()])
        expect(warnings.some((w) => w.includes('独立档案'))).toBe(true)
    })

    it('繁简写法差异不算改名', () => {
        expect(ambiguity(row({ name: '森澤佳奈' }), profile())).toEqual([])
    })

    it('靠别名命中但主名一致时不打扰（同一个人换了写法而已）', () => {
        expect(ambiguity(row(), profile({ match: { hits: 1, matchedName: '森泽佳奈', by: 'alias' } }))).toEqual([])
    })
})
