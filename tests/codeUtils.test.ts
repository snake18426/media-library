/** 番号解析与无码判断单测。 */
import { beforeAll, describe, expect, it } from 'bun:test'
import { parseCode, isUncensored, parseFilenameVariant, stripMultiPartSuffix } from '../server/libs/codeUtils.ts'
import { globalState } from '../server/libs/globalState.ts'

beforeAll(() => {
    globalState.filenameReplaceRules = []
})

describe('番号工具', () => {
    it('解析常规番号', () => {
        expect(parseCode('ABP-123.mp4')).toBe('ABP-123')
    })

    it('解析 FC2 番号', () => {
        expect(parseCode('FC2-PPV-1197848')).toBe('fc2-1197848')
    })

    it('按匹配列表判断无码', () => {
        expect(isUncensored('fc2-1197848', ['fc2'])).toBe(true)
        expect(isUncensored('ABP-123', ['fc2'])).toBe(false)
    })
})

describe('分集后缀', () => {
    it('去掉 cd 分集号', () => {
        expect(stripMultiPartSuffix('ABP-123-cd1')).toBe('ABP-123')
        expect(stripMultiPartSuffix('ABP-123-cd2')).toBe('ABP-123')
        expect(stripMultiPartSuffix('ABP-123_CD3')).toBe('ABP-123')
    })

    it('去掉纯数字与字母分集号', () => {
        expect(stripMultiPartSuffix('ABP-123-1')).toBe('ABP-123')
        expect(stripMultiPartSuffix('ABP-123_2')).toBe('ABP-123')
        expect(stripMultiPartSuffix('ABP-123-a')).toBe('ABP-123')
        expect(stripMultiPartSuffix('ABP-123_B')).toBe('ABP-123')
    })

    it('不误删番号本身的尾段', () => {
        // 110325-001 是番号，不是分集
        expect(stripMultiPartSuffix('110325-001')).toBe('110325-001')
        expect(stripMultiPartSuffix('ABP-186-UC')).toBe('ABP-186-UC')
        expect(stripMultiPartSuffix('ABP-123')).toBe('ABP-123')
    })
})

describe('版本标记', () => {
    it('识别 -U 为 AI 去码', () => {
        expect(parseFilenameVariant('ABP-186-U')).toEqual({ baseName: 'ABP-186', aiUncensored: true, chineseSubtitle: false })
    })

    it('识别 -C 为中文字幕', () => {
        expect(parseFilenameVariant('ABP-186-C')).toEqual({ baseName: 'ABP-186', aiUncensored: false, chineseSubtitle: true })
    })

    it('识别 -UC / -CU 组合', () => {
        expect(parseFilenameVariant('ABP-186-UC')).toEqual({ baseName: 'ABP-186', aiUncensored: true, chineseSubtitle: true })
        expect(parseFilenameVariant('ABP-186_CU')).toEqual({ baseName: 'ABP-186', aiUncensored: true, chineseSubtitle: true })
        expect(parseFilenameVariant('ABP-186-U-C')).toEqual({ baseName: 'ABP-186', aiUncensored: true, chineseSubtitle: true })
    })

    it('没有标记时原样返回', () => {
        expect(parseFilenameVariant('ABP-186')).toEqual({ baseName: 'ABP-186', aiUncensored: false, chineseSubtitle: false })
        expect(parseFilenameVariant('110325-001')).toEqual({ baseName: '110325-001', aiUncensored: false, chineseSubtitle: false })
    })

    it('与分集标记叠加使用', () => {
        expect(parseFilenameVariant('ABP-186-UC-cd1').baseName).toBe('ABP-186')
        expect(parseFilenameVariant('ABP-186-cd2-UC').baseName).toBe('ABP-186')
        expect(parseFilenameVariant('ABP-186-U-1')).toEqual({ baseName: 'ABP-186', aiUncensored: true, chineseSubtitle: false })
    })
})
