/** 媒体文件子表：按分集存编码，签名驱动重探，批次查询避免 N+1。 */
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-files-'))
process.env.NUXT_DB_PATH = join(root, 'library.db')
const libDir = join(root, 'media')

const { closeDb, getDb } = await import('../server/db/index.ts')
const { persistLibraryMovies } = await import('../server/db/items.ts')
const { createLibrary } = await import('../server/db/libraries.ts')
const { replaceItemFiles, loadItemFiles, loadItemFilesFor, setFilesSignature, listItemsNeedingFiles, countItemsNeedingFiles, clearItemFiles } = await import('../server/db/itemFiles.ts')

let libId = 0

const movie = (id: string): MovieListItem =>
    ({
        id,
        uid: Number(id),
        libraryId: libId,
        title: `标题 ${id}`,
        code: `ABC-${id}`,
        filePath: join(libDir, id, `ABC-${id}.mp4`),
        fileName: `ABC-${id}`,
        extension: '.mp4',
        folder: join(libDir, id),
        sourceFolder: join(libDir, id),
        fingerprint: `100-${id}`,
        actors: [],
        genres: []
    }) as unknown as MovieListItem

const file = (partIndex: number, over: Partial<Record<string, unknown>> = {}) => ({
    partIndex,
    label: partIndex ? `第 ${partIndex + 1} 集` : '全片',
    path: join(libDir, '1', `ABC-1-cd${partIndex + 1}.mkv`),
    size: 1024 * 1024 * (partIndex + 1),
    mtime: 1700000000000 + partIndex,
    duration: 3600,
    width: 1920,
    height: 1080,
    bitrate: 5_000_000,
    container: '.mkv',
    videoCodec: 'hevc',
    audioCodec: 'aac',
    hasAudio: true,
    audioTracks: [{ index: 1, ordinal: 0, type: 'audio' as const, codec: 'aac', language: 'jpn', title: '日语', channels: 2, bitmap: false, default: true }],
    subtitleTracks: [{ index: 2, ordinal: 0, type: 'subtitle' as const, codec: 'subrip', language: 'chi', title: '简体', channels: 0, bitmap: false, default: false }],
    probedAt: 1700000001000,
    ...over
})

beforeAll(() => {
    closeDb()
    libId = createLibrary({ name: '文件测试库', folder: libDir }).id
})

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

describe('item_files 读写', () => {
    it('多分集整体替换，读回按分集排序且编码/音轨完整', () => {
        persistLibraryMovies(libId, [movie('1')])
        replaceItemFiles('1', [file(1, { videoCodec: 'h264', container: '.mp4' }), file(0)])

        const files = loadItemFiles('1')
        expect(files.map((item) => item.partIndex)).toEqual([0, 1])
        expect(files[0].videoCodec).toBe('hevc')
        expect(files[0].audioTracks[0].codec).toBe('aac')
        expect(files[0].subtitleTracks[0].language).toBe('chi')
        expect(files[1].container).toBe('.mp4')
        expect(files[1].videoCodec).toBe('h264')
    })

    it('再次写入是替换而不是累加：分集减少时不留旧行', () => {
        replaceItemFiles('1', [file(0)])
        expect(loadItemFiles('1')).toHaveLength(1)
    })

    it('批量读取按条目分组', () => {
        persistLibraryMovies(libId, [movie('1'), movie('2')])
        replaceItemFiles('2', [file(0, { path: join(libDir, '2', 'ABC-2.mp4') })])
        const map = loadItemFilesFor(['1', '2'])
        expect(map.get('1')?.length).toBe(1)
        expect(map.get('2')?.[0].path).toBe(join(libDir, '2', 'ABC-2.mp4'))
        expect(loadItemFilesFor([]).size).toBe(0)

        // 库里存的是相对路径，读回才拼成绝对路径
        const raw = getDb().prepare('SELECT path FROM item_files WHERE item_id = ? LIMIT 1').get('2') as { path: string }
        expect(raw.path).toBe('2/ABC-2.mp4')
    })

    it('清空后读回空数组', () => {
        clearItemFiles('2')
        expect(loadItemFiles('2')).toEqual([])
    })
})

describe('待探测队列', () => {
    it('签名为空 / 与指纹不一致 / 从没探测过都进队列', () => {
        persistLibraryMovies(libId, [movie('1'), movie('2')])
        clearItemFiles('1')
        clearItemFiles('2')
        setFilesSignature('1', '')
        // 2 号：签名写旧值，模拟文件被换过
        setFilesSignature('2', 'stale')

        const ids = listItemsNeedingFiles(10).map((row) => row.id)
        expect(ids).toContain('1')
        expect(ids).toContain('2')
        expect(countItemsNeedingFiles()).toBeGreaterThanOrEqual(2)
    })

    it('签名与指纹一致且已有探测记录时不再进队列', () => {
        persistLibraryMovies(libId, [movie('1')])
        replaceItemFiles('1', [file(0)])
        setFilesSignature('1', '100-1')
        const ids = listItemsNeedingFiles(10).map((row) => row.id)
        expect(ids).not.toContain('1')
    })

    it('探测过但读不出编码的不会反复重试', () => {
        persistLibraryMovies(libId, [movie('3')])
        // 有行、probed_at 已写、签名等于指纹：队列里不该再出现
        replaceItemFiles('3', [file(0, { path: join(libDir, '3', 'ABC-3.mp4'), videoCodec: '', width: 0, height: 0 })])
        setFilesSignature('3', '100-3')
        const ids = listItemsNeedingFiles(10).map((row) => row.id)
        expect(ids).not.toContain('3')
    })

    it('扫描入库但还没探测的片子进队列（不管整理过没有）', () => {
        persistLibraryMovies(libId, [movie('9')])
        const ids = listItemsNeedingFiles(50).map((row) => row.id)
        expect(ids).toContain('9')
    })
})
