/** v17：标签字典与影片标签关联（同步、计数、回填、精确筛选）。 */
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-tags-'))
process.env.NUXT_DB_PATH = join(root, 'library.db')

const { closeDb, getDb } = await import('../server/db/index.ts')
const { upsertItem, purgeItem, persistLibraryMovies, loadMovies } = await import('../server/db/items.ts')
const { backfillItemTags, loadItemIdsForTag, loadItemTags, loadTagList, syncItemTags } = await import('../server/db/itemTags.ts')
const { createLibrary } = await import('../server/db/libraries.ts')

/** 标签名保留原始写法（大小写不同），测试里按不区分大小写找 */
const findTag = (name: string) => loadTagList(getDb()).find((tag) => tag.name.toLowerCase() === name.toLowerCase())

const mediaDir = join(root, 'media')
let baseLibId = 0
const movie = (id: string, genres: string[]): MovieListItem =>
    ({
        id,
        uid: Number(id),
        libraryId: baseLibId,
        title: `片 ${id}`,
        code: `T-${id}`,
        filePath: join(mediaDir, id, `${id}.mp4`),
        fileName: `T-${id}`,
        extension: '.mp4',
        folder: join(mediaDir, id),
        sourceFolder: join(mediaDir, id),
        fingerprint: `${id}-1`,
        actors: [],
        genres
    }) as unknown as MovieListItem

beforeAll(() => {
    getDb()
    baseLibId = createLibrary({ name: '标签测试库', folder: mediaDir }).id
})

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

describe('item_tags 同步', () => {
    it('写入影片时把标签落成字典 + 关联', () => {
        upsertItem(movie('1', ['剧情', '单体作品']))
        const tags = loadTagList(getDb())
        expect(tags.map((tag) => tag.name)).toContain('剧情')
        expect(tags.find((tag) => tag.name === '剧情')?.count).toBe(1)
    })

    it('标签名按去空白 + 小写判重，不会建出两条', () => {
        upsertItem(movie('2', [' 剧情 ', 'DRAMA']))
        upsertItem(movie('3', ['drama']))
        const rows = getDb().prepare("SELECT COUNT(*) AS c FROM tags WHERE lower(name) IN ('剧情', 'drama')").get() as { c: number }
        expect(rows.c).toBe(2)
    })

    it('同一部片重复写同一个标签只留一条关联', () => {
        upsertItem(movie('4', ['剧情', '剧情']))
        const rows = getDb().prepare("SELECT COUNT(*) AS c FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id = '4' AND t.name = '剧情'").get() as { c: number }
        expect(rows.c).toBe(1)
    })

    it('改标签会先清旧关联，计数跟着变', () => {
        upsertItem(movie('5', ['旧标签', '剧情']))
        expect(loadItemTags(getDb(), '5').map((tag) => tag.name).sort()).toEqual(['剧情', '旧标签'])
        upsertItem(movie('5', ['剧情']))
        expect(loadItemTags(getDb(), '5').map((tag) => tag.name)).toEqual(['剧情'])
        // 旧标签没有影片后不再出现在列表里
        expect(loadTagList(getDb()).some((tag) => tag.name === '旧标签')).toBe(false)
    })

    it('删除影片后关联与计数都会掉下来', () => {
        // 第 3 部片带的是 drama（写入时保留原始写法），删掉它计数应该 -1
        const before = findTag('drama')?.count || 0
        purgeItem('3')
        const after = findTag('drama')?.count || 0
        expect(after).toBe(before - 1)
        expect(loadItemTags(getDb(), '3')).toEqual([])
    })

    it('按标签取的影片是精确匹配，不会把「剧情片」算进「剧情」', () => {
        upsertItem(movie('6', ['剧情片']))
        const drama = loadTagList(getDb()).find((tag) => tag.name === '剧情')!
        const ids = loadItemIdsForTag(getDb(), drama.id)
        expect(ids).toContain('1')
        expect(ids).not.toContain('6')
    })

    it('覆盖写入后旧标签不再指向这条片', () => {
        const target = movie('7', ['新标签'])
        persistLibraryMovies(baseLibId, [target])
        // uid 会改写 id，按番号把落库后的 id 找出来
        const saved = loadMovies().find((item) => item.code === 'T-7')
        expect(saved).toBeTruthy()
        const drama = loadTagList(getDb()).find((tag) => tag.name === '剧情')
        if (drama) expect(loadItemIdsForTag(getDb(), drama.id)).not.toContain(saved!.id)
        const fresh = loadTagList(getDb()).find((tag) => tag.name === '新标签')
        expect(fresh).toBeTruthy()
        expect(loadItemIdsForTag(getDb(), fresh!.id)).toContain(saved!.id)
    })

    it('全量回填能重建关联', () => {
        backfillItemTags(getDb())
        const tag = loadTagList(getDb()).find((row) => row.name === '新标签')!
        // id 会被重建成 uid，所以按「有且只有这一条」校验
        expect(loadItemIdsForTag(getDb(), tag.id).length).toBe(1)
    })

    it('syncItemTags 支持外部传入解析器（批量时复用）', () => {
        syncItemTags(getDb(), [{ id: '8', genres: ['批量标签'] }])
        expect(loadItemTags(getDb(), '8').map((tag) => tag.name)).toEqual(['批量标签'])
    })
})
