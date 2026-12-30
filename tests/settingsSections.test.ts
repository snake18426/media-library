/**
 * 设置分区：每个设置页只管自己那几个字段。
 * 这里盯的是分组的完整性——加字段时若忘了归组，保存就不会落盘，而且没有任何报错。
 */
import { describe, expect, it } from 'bun:test'
import { EDITABLE_SCRAPE_FIELDS } from '../server/config/defaults.ts'
import { normalizeFieldSources, pickSettings, SCRAPE_BASIC_FIELDS, SCRAPE_COLLECT_FIELDS, SCRAPE_COVER_FIELDS, SCRAPE_MULTI_FIELDS, SCRAPE_RENAME_FIELDS, SCRAPE_SOURCE_FIELDS } from '../types.ts'
import { readSettingsSection, SETTINGS_SECTIONS } from '../server/service/settings/sections.ts'

const scrapeGroups = [SCRAPE_BASIC_FIELDS, SCRAPE_SOURCE_FIELDS, SCRAPE_COLLECT_FIELDS, SCRAPE_MULTI_FIELDS, SCRAPE_RENAME_FIELDS, SCRAPE_COVER_FIELDS]

describe('字段来源迁移', () => {
    it('旧扁平结构同时迁移到有码 / 无码，旧单源字符串转成数组', () => {
        expect(normalizeFieldSources({ title: 'JAVLIBRARY', actors: ['JAVDB', 'JAVBUS'], plot: 'auto' })).toEqual({
            censored: { title: ['JAVLIBRARY'], actors: ['JAVDB', 'JAVBUS'] },
            uncensored: { title: ['JAVLIBRARY'], actors: ['JAVDB', 'JAVBUS'] }
        })
    })

    it('新的有码 / 无码结构互不串组，非法值被丢弃', () => {
        expect(
            normalizeFieldSources({
                censored: { title: ['JAVDB', 'JAVDB', 'NOPE'] },
                uncensored: { title: ['AVSOX'] }
            })
        ).toEqual({
            censored: { title: ['JAVDB'] },
            uncensored: { title: ['AVSOX'] }
        })
    })
})

describe('刮削字段分组', () => {
    it('六组的并集覆盖全部可编辑字段', () => {
        const covered = new Set(scrapeGroups.flat())
        const missing = EDITABLE_SCRAPE_FIELDS.filter((field) => !covered.has(field))
        expect(missing).toEqual([])
    })

    it('没有字段被两个页面同时认领', () => {
        const seen = new Set<string>()
        const duplicated: string[] = []
        for (const field of scrapeGroups.flat()) {
            if (seen.has(field)) duplicated.push(field)
            seen.add(field)
        }
        expect(duplicated).toEqual([])
    })

    it('保存时只挑本页字段，别页的键不会混进来', () => {
        const full = { skipVideosWithNfo: true, folderNameTemplate: '$code', enableFaceCrop: true, AVMOO: 'https://a' } as unknown as ScrapeSettings
        expect(pickSettings(full, SCRAPE_BASIC_FIELDS)).toEqual({ skipVideosWithNfo: true })
        expect(pickSettings(full, SCRAPE_RENAME_FIELDS)).toEqual({ folderNameTemplate: '$code' })
        expect(pickSettings(full, SCRAPE_COVER_FIELDS)).toEqual({ enableFaceCrop: true })
    })
})

describe('分区接口', () => {
    it('刮削六个分区各自只回自己的键', () => {
        const scrape = readSettingsSection('scrape').scrapeSettings as Record<string, unknown>
        expect(Object.keys(scrape).sort()).toEqual([...SCRAPE_BASIC_FIELDS].sort())
        // 封面参数不该出现在扫描选项里
        expect(scrape).not.toHaveProperty('enableFaceCrop')
        // 三条过滤规则并进扫描选项
        expect(Object.keys(readSettingsSection('scrape'))).toContain('excludedGenres')

        const sources = readSettingsSection('sources').scrapeSettings as Record<string, unknown>
        expect(Object.keys(sources).sort()).toEqual([...SCRAPE_SOURCE_FIELDS].sort())

        const collect = readSettingsSection('collect').scrapeSettings as Record<string, unknown>
        expect(Object.keys(collect).sort()).toEqual([...SCRAPE_COLLECT_FIELDS].sort())
        expect(collect).not.toHaveProperty('fieldSources')
        expect(collect).not.toHaveProperty('sourcePriority')

        const multi = readSettingsSection('multi').scrapeSettings as Record<string, unknown>
        expect(Object.keys(multi).sort()).toEqual([...SCRAPE_MULTI_FIELDS].sort())
        expect(multi.fieldSources).toEqual({ censored: {}, uncensored: {} })

        const rename = readSettingsSection('rename').scrapeSettings as Record<string, unknown>
        expect(Object.keys(rename).sort()).toEqual([...SCRAPE_RENAME_FIELDS].sort())

        const covers = readSettingsSection('covers').scrapeSettings as Record<string, unknown>
        expect(Object.keys(covers).sort()).toEqual([...SCRAPE_COVER_FIELDS].sort())
    })

    it('媒体库 / 外观各回各的键', () => {
        // 库目录归每条 library.folder 管，媒体库分区只剩定时扫描
        expect(Object.keys(readSettingsSection('library'))).toEqual(['autoScanSettings'])
        expect(Object.keys(readSettingsSection('appearance')).sort()).toEqual(['appearance', 'site'])
    })

    it('分区清单与接口一一对应', () => {
        expect(SETTINGS_SECTIONS).toEqual(['scrape', 'sources', 'collect', 'multi', 'rename', 'covers', 'library', 'playback', 'appearance'])
    })
})
