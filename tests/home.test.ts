/** 首页聚合：每日推荐跨媒体库分散，不把同一库的相邻 id 取成一屏。 */
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-home-'))
process.env.NUXT_DB_PATH = join(root, 'library.db')

const { closeDb } = await import('../server/db/index.ts')
const { persistLibraryMovies } = await import('../server/db/items.ts')
const { createLibrary } = await import('../server/db/libraries.ts')
const { dailyPicks } = await import('../server/db/home.ts')

const movie = (id: string, over: Partial<MovieListItem> = {}): MovieListItem =>
    ({
        id,
        filePath: `/media/${id}.mp4`,
        folder: '/media',
        sourceFolder: '/media',
        title: `标题 ${id}`,
        code: `ABC-${id}`,
        actors: ['甲'],
        genres: ['乙'],
        releaseDate: '2024-01-01',
        fileSize: 123,
        hasPoster: true,
        ...over
    }) as MovieListItem

beforeAll(() => {
    closeDb()
})

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

describe('每日推荐 dailyPicks', () => {
    it('跨媒体库分散，且条目不重复', () => {
        const libA = createLibrary({ name: '库A', folder: 'D:/A' })
        const libB = createLibrary({ name: '库B', folder: 'D:/B' })
        const libC = createLibrary({ name: '库C', folder: 'D:/C' })
        const batch = (lib: ReturnType<typeof createLibrary>, prefix: string, n: number) =>
            Array.from({ length: n }, (_, i) =>
                movie(`${prefix}${i + 1}`, { libraryId: lib.id, filePath: `${lib.folder}/${prefix}${i + 1}.mp4`, folder: lib.folder, sourceFolder: lib.folder })
            )
        persistLibraryMovies(libA.id, batch(libA, '1', 6))
        persistLibraryMovies(libB.id, batch(libB, '2', 6))
        persistLibraryMovies(libC.id, batch(libC, '3', 6))

        const picks = dailyPicks(5)
        expect(picks.length).toBe(5)
        const libs = picks.map((pick) => pick.libraryId)
        // 不能整屏都来自同一个库：旧实现按 id 连续 OFFSET 会塌缩到单库
        expect(new Set(libs).size).toBeGreaterThanOrEqual(2)
        expect(new Set(picks.map((pick) => pick.id)).size).toBe(5)
    })

    it('不挑没有封面或背景图的条目', () => {
        const lib = createLibrary({ name: '无图库', folder: 'D:/NoImage' })
        persistLibraryMovies(lib.id, [
            movie('noimage', { libraryId: lib.id, filePath: 'D:/NoImage/noimage.mp4', folder: 'D:/NoImage', hasPoster: false, hasFanart: false })
        ])
        const picks = dailyPicks(20)
        expect(picks.some((pick) => pick.code === 'ABC-noimage')).toBe(false)
    })

    it('同一天结果固定，第二天不与昨天重复', () => {
        const day1 = new Date(2025, 0, 1, 10, 0, 0)
        const day2 = new Date(2025, 0, 2, 10, 0, 0)
        const first = dailyPicks(5, day1)
        expect(first.length).toBe(5)
        // 同一天重复请求拿到同一批
        expect(dailyPicks(5, day1).map((item) => item.id)).toEqual(first.map((item) => item.id))

        const second = dailyPicks(5, day2)
        expect(second.length).toBe(5)
        const yesterdays = new Set(first.map((item) => item.id))
        expect(second.some((item) => yesterdays.has(item.id))).toBe(false)
        // 今天也同样是固定的一批
        expect(dailyPicks(5, day2).map((item) => item.id)).toEqual(second.map((item) => item.id))
    })
})
