/** 列表查询（SQL 下沉）：筛选、搜索、标签、演员、收藏、排序与分页。 */
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-query-'))
process.env.NUXT_DB_PATH = join(root, 'library.db')

const { closeDb, getDb } = await import('../server/db/index.ts')
const { upsertItem, setFavorite } = await import('../server/db/items.ts')
const { createLibrary } = await import('../server/db/libraries.ts')
const { queryItems } = await import('../server/db/query.ts')

const mediaDir = join(root, 'media')
let baseLibId = 0
const movie = (id: string, over: Partial<MovieListItem> = {}): MovieListItem =>
    ({
        id,
        filePath: join(mediaDir, `${id}.mp4`),
        folder: mediaDir,
        sourceFolder: mediaDir,
        title: `标题 ${id}`,
        code: `ABC-${id}`,
        libraryId: baseLibId,
        actors: ['演员甲'],
        genres: ['剧情'],
        releaseDate: '2024-01-01',
        fileSize: 123,
        ...over
    }) as MovieListItem

beforeAll(() => {
    closeDb()
    getDb()
    baseLibId = createLibrary({ name: '基础库', folder: mediaDir }).id
})

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

describe('列表查询', () => {
    it('分页：每页条数与偏移正确，两页不重复', () => {
        for (let i = 1; i <= 6; i++) upsertItem(movie(`pg${i}`, { code: `PG-${i}` }))
        const first = queryItems({ page: 1, pageSize: 2, sort: 'code' })
        expect(first.list).toHaveLength(2)
        const second = queryItems({ page: 2, pageSize: 2, sort: 'code' })
        expect(second.list).toHaveLength(2)
        expect(second.list.every((item) => !first.list.some((f) => f.id === item.id))).toBe(true)
    })

    it('按库筛选：只返回归属该库的条目', () => {
        const lib = createLibrary({ name: '查询库', folder: 'D:/Media/Query' })
        const m1 = movie('q1', { libraryId: lib.id, filePath: 'D:/Media/Query/a.mp4' })
        const m2 = movie('q2')
        upsertItem(m1)
        upsertItem(m2)

        const result = queryItems({ libraryId: lib.id })
        const ids = result.list.map((item) => item.id)
        expect(ids).toContain(m1.id)
        expect(ids).not.toContain(m2.id)
    })

    it('按有码 / 无码筛选', () => {
        const c1 = movie('c1', { uncensored: false, code: 'CEN-1' })
        const u1 = movie('u1', { uncensored: true, code: 'UNC-1' })
        upsertItem(c1)
        upsertItem(u1)
        const censored = queryItems({ type: 'censored', sort: 'code' })
        expect(censored.list.every((item) => !item.uncensored)).toBe(true)
        expect(censored.list.some((item) => item.id === c1.id)).toBe(true)
        const uncensored = queryItems({ type: 'uncensored', sort: 'code' })
        expect(uncensored.list.every((item) => item.uncensored)).toBe(true)
        expect(uncensored.list.some((item) => item.id === u1.id)).toBe(true)
    })

    it('只看收藏', () => {
        const f1 = movie('f1', { code: 'FAV-1' })
        const f2 = movie('f2', { code: 'FAV-2' })
        upsertItem(f1)
        upsertItem(f2)
        setFavorite(f1.id, true)
        const result = queryItems({ favoriteOnly: true })
        expect(result.list.every((item) => item.favorite)).toBe(true)
        expect(result.list.some((item) => item.id === f1.id)).toBe(true)
        expect(result.list.some((item) => item.id === f2.id)).toBe(false)
    })

    it('关键词 all：番号 / 标题 / 演员 / 标签都能命中', () => {
        upsertItem(
            movie('s1', {
                code: 'ZZZ-777',
                title: '独一无双夜',
                actors: ['独目演员'],
                genres: ['独悬疑']
            })
        )
        expect(queryItems({ searchType: 'all', searchKey: 'ZZZ-777' }).filtered).toBe(1)
        expect(queryItems({ searchType: 'all', searchKey: '无双夜' }).filtered).toBe(1)
        expect(queryItems({ searchType: 'all', searchKey: '独目' }).filtered).toBe(1)
        expect(queryItems({ searchType: 'all', searchKey: '独悬疑' }).filtered).toBe(1)
        expect(queryItems({ searchType: 'all', searchKey: '不存在的词xyz' }).filtered).toBe(0)
    })

    it('按字段精确搜索：标题 / 文件名', () => {
        upsertItem(movie('t1', { title: '晚风轻拂', fileName: 'evening.mp4' }))
        expect(queryItems({ searchType: 'title', searchKey: '晚风' }).filtered).toBe(1)
        expect(queryItems({ searchType: 'fileName', searchKey: 'evening' }).filtered).toBe(1)
        expect(queryItems({ searchType: 'title', searchKey: '秋日晴空' }).filtered).toBe(0)
    })

    it('排序：按番号正序 / 倒序', () => {
        upsertItem(movie('o1', { code: 'SORT-002' }))
        upsertItem(movie('o2', { code: 'SORT-010' }))
        upsertItem(movie('o3', { code: 'SORT-001' }))
        const pick = (list: MovieListItem[]) => list.filter((item) => item.code.startsWith('SORT-')).map((item) => item.code)
        const asc = queryItems({ sort: 'code', order: 'asc' })
        expect(pick(asc.list)).toEqual(['SORT-001', 'SORT-002', 'SORT-010'])
        const desc = queryItems({ sort: 'code', order: 'desc' })
        expect(pick(desc.list)).toEqual(['SORT-010', 'SORT-002', 'SORT-001'])
    })
})
