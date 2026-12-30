/** 路径工具：目录归属、规范化解析与越权判断。 */
import { describe, expect, it } from 'bun:test'
import { isUnderPath, isUnderAnyRoot, safeResolvePath } from '../server/libs/pathUtils.ts'

describe('isUnderPath', () => {
    it('等于根目录或位于其下才算命中', () => {
        expect(isUnderPath('D:/Media', 'D:/Media/a.mp4')).toBe(true)
        expect(isUnderPath('D:/Media', 'D:/Media')).toBe(true)
        expect(isUnderPath('D:/Media', 'E:/Other/a.mp4')).toBe(false)
    })

    it('跨平台、大小写不敏感，反斜杠也能匹配', () => {
        expect(isUnderPath('d:\\media', 'D:/Media/sub/b.mkv')).toBe(true)
    })

    it('前缀相似但不同目录不算命中', () => {
        expect(isUnderPath('D:/Media', 'D:/MediaBackup/a.mp4')).toBe(false)
    })
})

describe('safeResolvePath', () => {
    it('合法路径解析为绝对路径', () => {
        expect(safeResolvePath('D:/Media/a.mp4')).toBeTruthy()
    })

    it('空值与非字符串返回 null', () => {
        expect(safeResolvePath('')).toBeNull()
        expect(safeResolvePath('   ')).toBeNull()
    })
})

describe('isUnderAnyRoot', () => {
    it('roots 为空时视为未限制', () => {
        expect(isUnderAnyRoot('D:/anywhere', [])).toBe(true)
    })

    it('落在任一 roots 下即命中', () => {
        expect(isUnderAnyRoot('D:/Lib2/x.mkv', ['D:/Lib1', 'D:/Lib2'])).toBe(true)
        expect(isUnderAnyRoot('E:/Out/x.mkv', ['D:/Lib1', 'D:/Lib2'])).toBe(false)
    })
})
