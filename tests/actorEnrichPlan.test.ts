/** 补全后的主名与别名规划（纯函数，不连站点）。 */
import { describe, expect, it } from 'bun:test'
import { planIdentity } from '../server/service/actor/enrich.ts'

describe('planIdentity', () => {
    it('主名跟着站点走：旧名降为别名', () => {
        const plan = planIdentity({
            oldName: '森沢かな',
            oldAliases: [],
            profileName: '森泽佳奈',
            profileAliases: ['Asakura Ayana'],
            aliasIndex: new Map()
        })
        expect(plan.nextName).toBe('森泽佳奈')
        expect(plan.renamed).toBe(true)
        expect(plan.aliases).toContain('森沢かな')
        expect(plan.aliases).toContain('Asakura Ayana')
        // 主名不能自己当自己的别名
        expect(plan.aliases).not.toContain('森泽佳奈')
    })

    it('名字没变时不改名，简繁差异也算同名', () => {
        const plan = planIdentity({
            oldName: '森澤佳奈',
            oldAliases: [],
            profileName: '森泽佳奈',
            profileAliases: [],
            aliasIndex: new Map()
        })
        expect(plan.renamed).toBe(false)
        expect(plan.nextName).toBe('森泽佳奈')
        expect(plan.aliases).toEqual([])
    })

    it('旧别名与抓到的别名合并去重（简繁同一写法只留一条）', () => {
        const plan = planIdentity({
            oldName: 'A',
            oldAliases: ['藤原遼子', 'miru'],
            profileName: 'A',
            profileAliases: ['藤原辽子', 'Miru', 'B'],
            aliasIndex: new Map()
        })
        expect(plan.aliases).toEqual(['藤原遼子', 'miru', 'B'])
    })

    it('已经是别人的别名时跳过并记录，不把人揉在一起', () => {
        const index = new Map([['miru', 'Miru']])
        const plan = planIdentity({
            oldName: '坂道みる',
            oldAliases: ['miru'],
            profileName: '坂道みる',
            profileAliases: [],
            aliasIndex: index
        })
        expect(plan.aliases).toEqual([])
        expect(plan.skippedAliases).toEqual([{ alias: 'miru', owner: 'Miru' }])
    })

    it('自己档案里的旧名与别名不算冲突（调用方要先把 self 从索引里剔掉）', () => {
        // 这里模拟「已剔除 self」之后的索引：为空
        const plan = planIdentity({
            oldName: '森沢かな',
            oldAliases: ['Asakura Ayana'],
            profileName: '森泽佳奈',
            profileAliases: ['Asakura Ayana', 'Kana Morisawa'],
            aliasIndex: new Map()
        })
        expect(plan.aliases).toEqual(['森沢かな', 'Asakura Ayana', 'Kana Morisawa'])
        expect(plan.skippedAliases).toEqual([])
    })

    it('指向自己的别名不算冲突', () => {
        const index = new Map([['kana', '森泽佳奈']])
        const plan = planIdentity({
            oldName: '森泽佳奈',
            oldAliases: [],
            profileName: '森泽佳奈',
            profileAliases: ['kana'],
            aliasIndex: index
        })
        expect(plan.aliases).toEqual(['kana'])
        expect(plan.skippedAliases).toEqual([])
    })
})
