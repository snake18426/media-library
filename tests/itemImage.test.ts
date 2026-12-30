/** 条目图片解析：多种文件名与「与视频同名的图片」。 */
import { describe, expect, it, afterAll } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { imageCandidates, imageMimeType, resolveItemImage } from '../server/libs/itemImage.ts'

const dir = mkdtempSync(join(tmpdir(), 'vt-img-'))
const touch = (name: string): void => writeFileSync(join(dir, name), 'x')

afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** 模拟一条已入库的影片 */
const movie = (fileName = 'ABC-123.mp4') => ({ folder: dir, fileName, filePath: join(dir, fileName) })

describe('imageCandidates', () => {
    it('poster 只认 poster.* 与 <视频名>-poster.*，不把同名图当封面', () => {
        const list = imageCandidates(movie(), 'poster')
        expect(list[0].endsWith('poster.jpg')).toBe(true)
        expect(list.some((item) => item.endsWith('ABC-123.jpg'))).toBe(false)
        expect(list.some((item) => item.endsWith('ABC-123-poster.png'))).toBe(true)
    })

    it('fanart 优先级：fanart.* → <视频名>-fanart.* → 与视频同名', () => {
        const list = imageCandidates(movie(), 'fanart')
        const indexFanart = list.findIndex((item) => item.endsWith('fanart.jpg'))
        const indexSuffix = list.findIndex((item) => item.endsWith('ABC-123-fanart.jpg'))
        const indexSame = list.findIndex((item) => item.endsWith('ABC-123.jpg'))
        expect(indexFanart).toBeLessThan(indexSuffix)
        expect(indexSuffix).toBeLessThan(indexSame)
        expect(indexSame).toBeGreaterThan(-1)
    })

    it('没有文件名时只返回固定名候选', () => {
        const list = imageCandidates({ folder: dir }, 'fanart')
        expect(list).toHaveLength(4)
        expect(list.every((item) => item.includes('fanart'))).toBe(true)
    })
})

describe('resolveItemImage', () => {
    it('只有同名图片时，作为背景图被识别', () => {
        touch('ABC-123.mp4')
        touch('ABC-123.jpg')
        expect(resolveItemImage(movie(), 'fanart')).toBe(join(dir, 'ABC-123.jpg'))
        // 封面不认同名图
        expect(resolveItemImage(movie(), 'poster')).toBeNull()
    })

    it('同时存在 fanart.png 与同名图时，优先 fanart.png', () => {
        touch('fanart.png')
        const hit = resolveItemImage(movie(), 'fanart')
        expect(hit).toBe(join(dir, 'fanart.png'))
        expect(imageMimeType(hit!)).toBe('image/png')
    })

    it('poster.jpg 存在时封面直接用', () => {
        touch('poster.jpg')
        expect(resolveItemImage(movie(), 'poster')).toBe(join(dir, 'poster.jpg'))
    })

    it('支持 <视频名>-fanart 后缀与 webp', () => {
        // 用独立子目录，避免碰到上面用例留下的通用 fanart.png
        const sub = join(dir, 'sub')
        mkdirSync(sub, { recursive: true })
        writeFileSync(join(sub, 'DEF-456.mp4'), 'x')
        writeFileSync(join(sub, 'DEF-456-fanart.webp'), 'x')
        const hit = resolveItemImage({ folder: sub, fileName: 'DEF-456.mp4', filePath: join(sub, 'DEF-456.mp4') }, 'fanart')
        expect(hit).toBe(join(sub, 'DEF-456-fanart.webp'))
        expect(imageMimeType(hit!)).toBe('image/webp')
    })
})

describe('imageMimeType', () => {
    it('按扩展名返回类型', () => {
        expect(imageMimeType('/a/b.jpg')).toBe('image/jpeg')
        expect(imageMimeType('/a/b.JPEG')).toBe('image/jpeg')
        expect(imageMimeType('/a/b.png')).toBe('image/png')
        expect(imageMimeType('/a/b.webp')).toBe('image/webp')
    })
})
