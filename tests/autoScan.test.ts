/** 定时扫描设置归一化与执行器重建。 */
import { describe, expect, it } from 'bun:test'
import { normalizeAutoScanSettings } from '../server/service/settings/autoScanRules.ts'

const fallback = { enabled: false, time: '03:30', libraryIds: [] as number[] }

describe('normalizeAutoScanSettings', () => {
    it('合法值原样保留', () => {
        const next = normalizeAutoScanSettings({ enabled: true, time: '23:05', libraryIds: [1, 2] }, fallback)
        expect(next).toEqual({ enabled: true, time: '23:05', libraryIds: [1, 2] })
    })

    it('非法时间回落到默认值', () => {
        expect(normalizeAutoScanSettings({ time: '25:00' }, fallback).time).toBe('03:30')
        expect(normalizeAutoScanSettings({ time: '9:5' }, fallback).time).toBe('03:30')
    })

    it('库 id 去重并过滤非法项', () => {
        expect(normalizeAutoScanSettings({ libraryIds: [1, 1, '2', -3, 0, 'x'] }, fallback).libraryIds).toEqual([1, 2])
    })

    it('缺字段时保留旧值', () => {
        const next = normalizeAutoScanSettings({ libraryIds: [5] }, { enabled: true, time: '01:00', libraryIds: [9] })
        expect(next).toEqual({ enabled: true, time: '01:00', libraryIds: [5] })
    })

    it('非对象输入按默认处理', () => {
        expect(normalizeAutoScanSettings(null, fallback)).toEqual(fallback)
    })
})
