/** 播放文件解析：单文件去重、分集排序、缺失文件的兜底。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, describe, expect, it } from 'bun:test'
import { resolveVideoParts, videoMimeType } from '../server/libs/videoFile.ts'

const root = mkdtempSync(join(tmpdir(), 'vt-parts-'))

afterAll(() => {
    rmSync(root, { recursive: true, force: true })
})

/** 造一个最小可用的影片信息，只填解析需要的字段 */
function makeMovie(overrides: Partial<MovieListItem>): MovieListItem {
    return {
        id: 'X',
        code: 'ABC-123',
        folder: root,
        fileName: 'ABC-123',
        extension: '.mp4',
        filePath: '',
        ...overrides
    } as MovieListItem
}

describe('resolveVideoParts', () => {
    it('单文件：整理后的路径与原始路径重合时只返回一条', () => {
        const file = join(root, 'ABC-123.mp4')
        writeFileSync(file, 'x')
        const parts = resolveVideoParts(makeMovie({ filePath: file, fileName: 'ABC-123' }))
        expect(parts).toHaveLength(1)
        expect(parts[0].label).toBe('全片')
        expect(parts[0].filePath).toBe(file)
    })

    it('分集：按 cd1..cd5 顺序返回，并带集数标签', () => {
        const folder = join(root, 'parts')
        mkdirSync(folder, { recursive: true })
        writeFileSync(join(folder, 'ABC-123-cd1.mp4'), 'aa')
        writeFileSync(join(folder, 'ABC-123-cd2.mp4'), 'bb')
        const parts = resolveVideoParts(makeMovie({ folder, fileName: 'ABC-123-CD1' }))
        expect(parts.map((part) => part.label)).toEqual(['第 1 集', '第 2 集'])
        expect(parts.map((part) => part.index)).toEqual([0, 1])
    })

    it('整理后文件缺失时退回扫描时的原路径', () => {
        const folder = join(root, 'empty')
        mkdirSync(folder, { recursive: true })
        const source = join(root, 'source.mp4')
        writeFileSync(source, 'x')
        const parts = resolveVideoParts(makeMovie({ folder, filePath: source }))
        expect(parts).toHaveLength(1)
        expect(parts[0].filePath).toBe(source)
    })

    it('一个都找不到时返回空数组，接口据此回 404', () => {
        const folder = join(root, 'missing')
        mkdirSync(folder, { recursive: true })
        expect(resolveVideoParts(makeMovie({ folder, filePath: '' }))).toEqual([])
    })
})

describe('videoMimeType', () => {
    it('常见容器映射到视频类型', () => {
        expect(videoMimeType('a.mp4')).toBe('video/mp4')
        expect(videoMimeType('a.MKV')).toBe('video/x-matroska')
        expect(videoMimeType('a.m2ts')).toBe('video/mp2t')
    })

    it('未知扩展名退回二进制流，避免被当成文本', () => {
        expect(videoMimeType('a.xyz')).toBe('application/octet-stream')
    })
})
