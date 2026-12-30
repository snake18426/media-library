/** v14：演员允许同名 + 影片演员关联表（回填、同步、合并、删除）。 */
import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-ia-'))
process.env.NUXT_DB_PATH = join(root, 'library.db')

const { closeDb, getDb } = await import('../server/db/index.ts')
const { upsertItem, purgeItem, loadMovies } = await import('../server/db/items.ts')
const { generateNfoFile } = await import('../server/libs/nfo.ts')
const { createLibrary } = await import('../server/db/libraries.ts')
const { saveActor, createActor, getActor, getActorById, ensureActors, listActorRows, mergeActorInto, mergeDuplicateActors, deleteActor, setActorFavorite } = await import('../server/db/actors.ts')
const { loadActorItemIds, syncItemActors, backfillItemActors, loadActorWorkCounts, loadItemActors, loadItemIdsForActors, resolveActorIdsByName } = await import('../server/db/itemActors.ts')

const mediaDir = join(root, 'media')
let baseLibId = 0
const movie = (id: string, actors: string[]): MovieListItem =>
    ({
        id,
        uid: Number(id),
        libraryId: baseLibId,
        title: `片 ${id}`,
        code: `ABP-${id}`,
        filePath: join(mediaDir, id, `${id}.mp4`),
        fileName: `ABP-${id}`,
        extension: '.mp4',
        folder: join(mediaDir, id),
        sourceFolder: join(mediaDir, id),
        fingerprint: `${id}-1`,
        actors,
        genres: []
    }) as unknown as MovieListItem

beforeAll(() => {
    getDb()
    baseLibId = createLibrary({ name: '演员测试库', folder: mediaDir }).id
})

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

describe('演员表允许同名', () => {
    it('两条同名档案可以共存（name 不再是主键 / 唯一键）', () => {
        const a = saveActor({ name: '佐藤A', birthday: '1990-01-01' })
        const b = createActor('佐藤A')
        expect(a.id).not.toBe(b.id)
        expect(a.id).not.toBe(b.id)
        expect(listActorRows().filter((row) => row.name === '佐藤A')).toHaveLength(2)
    })

    it('按名字取档案时挑资料更全的一条（不是合并两条）', () => {
        const withData = listActorRows().find((row) => row.name === '佐藤A' && row.birthday)!
        const picked = getActor('佐藤A')
        expect(picked?.id).toBe(withData.id)
        expect(picked?.birthday).toBe('1990-01-01')
        // 另一条空档案的资料不会凭空合并进来
        expect(picked?.height).toBeNull()
    })

    it('按 id 更新不会新建行', () => {
        const before = listActorRows().length
        const row = listActorRows().find((item) => item.name === '佐藤A')!
        saveActor({ id: row.id, name: '佐藤A子', cup: 'D' })
        expect(listActorRows().length).toBe(before)
        expect(getActorById(row.id)?.name).toBe('佐藤A子')
        expect(getActorById(row.id)?.cup).toBe('D')
    })

    it('ensureActors 不再重复建同名空档案', () => {
        const before = listActorRows().length
        ensureActors(['佐藤A子', '完全新人'])
        expect(listActorRows().length).toBe(before + 1)
    })
})

describe('item_actors 关联', () => {
    it('写入影片时按名字解析出 actor_id 并同步', () => {
        const owner = saveActor({ name: '演员甲' })
        upsertItem(movie('1', ['演员甲']))
        expect(loadActorItemIds(getDb(), owner.id)).toEqual(['1'])
    })

    it('别名也能解析到同一位演员', () => {
        const owner = saveActor({ name: '演员乙', aliases: ['乙酱'] })
        upsertItem(movie('2', ['乙酱']))
        expect(loadActorItemIds(getDb(), owner.id)).toEqual(['2'])
    })

    it('同名时优先关联到资料更全的档案', () => {
        const rich = saveActor({ name: '同名者', birthday: '1995-05-05', height: 160 })
        saveActor({ name: '同名者' })
        upsertItem(movie('3', ['同名者']))
        expect(loadActorItemIds(getDb(), rich.id)).toEqual(['3'])
    })

    it('一部影片多个演员、重复名字只留一条关联', () => {
        const a = saveActor({ name: '多人甲' })
        const b = saveActor({ name: '多人乙' })
        upsertItem(movie('4', ['多人甲', '多人乙', '多人甲']))
        expect(loadActorItemIds(getDb(), a.id)).toEqual(['4'])
        expect(loadActorItemIds(getDb(), b.id)).toEqual(['4'])
    })

    it('关联表能一次统计每人的作品数与最近入库时间', () => {
        const counts = loadActorWorkCounts(getDb())
        const owner = getActor('演员甲')!
        expect(counts.get(owner.id)?.count).toBe(1)
        expect(counts.get(owner.id)?.latest).toBeGreaterThan(0)
    })

    it('items.actors 列已删除后，回填直接返回 0 且不动现有关联', () => {
        const before = (getDb().prepare('SELECT COUNT(*) AS c FROM item_actors').get() as { c: number }).c
        expect(backfillItemActors(getDb())).toBe(0)
        expect((getDb().prepare('SELECT COUNT(*) AS c FROM item_actors').get() as { c: number }).c).toBe(before)
    })

    it('删除影片时清掉它的关联行', () => {
        const owner = getActor('演员甲')!
        purgeItem('1')
        expect(loadActorItemIds(getDb(), owner.id)).toEqual([])
    })
})

describe('合并与删除', () => {
    it('合并演员时作品关联一起挪过去', async () => {
        const a = saveActor({ name: '合并甲' })
        const b = saveActor({ name: '合并乙' })
        upsertItem(movie('5', ['合并甲', '合并乙']))
        await mergeActorInto(a.id, b.id)
        expect(loadActorItemIds(getDb(), a.id)).toEqual(['5'])
        expect(getActorById(b.id)).toBeNull()
        // 被合并的名字进了别名
        expect(getActorById(a.id)?.aliases).toContain('合并乙')
    })

    it('合并演员时收藏标记归并：任一被合并档案为真，keeper 保留收藏', async () => {
        const a = saveActor({ name: '收藏甲' })
        const b = saveActor({ name: '收藏乙' })
        await setActorFavorite(b.id, true)
        await mergeActorInto(a.id, b.id)
        expect(getActorById(a.id)?.favorite).toBe(true)
    })

    it('删除演员时清掉它的关联行', () => {
        const row = saveActor({ name: '删除者' })
        syncItemActors(getDb(), [{ id: '5', actors: ['删除者'] }])
        expect(loadActorItemIds(getDb(), row.id)).toEqual(['5'])
        deleteActor(row.id)
        expect(loadActorItemIds(getDb(), row.id)).toEqual([])
        expect(getActorById(row.id)).toBeNull()
    })
})


describe('同名档案不会被自动合并（拆出来的人要留得住）', () => {
    it('标了 distinct 的同名档案，自动合并不会碰它', async () => {
        const rich = saveActor({ name: '同名W', birthday: '1990-01-01', height: 160, bio: '有资料' })
        const split = saveActor({ id: createActor('同名W').id, name: '同名W', distinct: true })
        upsertItem(movie('10', ['同名W']))
        // 名字一样时解析会挑资料最全的那条；这里直接把关联写到拆出来的档案上，
        // 用来验证「合并不会碰 distinct 行」这件事本身
        getDb().prepare("UPDATE item_actors SET actor_id = ? WHERE item_id = '10'").run(split.id)
        expect(loadActorItemIds(getDb(), split.id)).toEqual(['10'])

        // 合并会清掉别的用例留下的同名人，这里只关心这一对是否安然无恙
        await mergeDuplicateActors()
        expect(getActorById(split.id)).not.toBeNull()
        expect(getActorById(rich.id)).not.toBeNull()
        // 关联还留在拆出来的那位名下
        expect(loadActorItemIds(getDb(), split.id)).toEqual(['10'])
        expect(loadActorItemIds(getDb(), rich.id)).toEqual([])
    })

    it('没有 distinct 的同名空档案仍会被自动合并（保持原有清理能力）', async () => {
        const keeper = saveActor({ name: '同名V', birthday: '1991-01-01' })
        createActor('同名V')
        const result = await mergeDuplicateActors()
        expect(result.merged).toBeGreaterThanOrEqual(1)
        const rows = listActorRows().filter((row) => row.name === '同名V')
        expect(rows).toHaveLength(1)
        expect(rows[0].id).toBe(keeper.id)
    })
})


describe('署名（credit name）：归属靠 id、显示用原名', () => {
    it('影片里写的是别名，关联到主档但保留署名', () => {
        const main = saveActor({ name: '署名主名', aliases: ['署名别名'] })
        upsertItem(movie('20', ['署名别名']))
        const [link] = loadItemActors(getDb(), '20')
        expect(link.actorId).toBe(main.id)
        expect(link.creditName).toBe('署名别名')
        expect(link.name).toBe('署名主名')
    })

    it('按名字（含别名）能解析到演员 id', () => {
        const main = saveActor({ name: '解析主名', aliases: ['解析别名'] })
        expect(resolveActorIdsByName(getDb(), '解析主名')).toEqual([main.id])
        expect(resolveActorIdsByName(getDb(), '解析别名')).toEqual([main.id])
        expect(resolveActorIdsByName(getDb(), '完全无关')).toEqual([])
    })

    it('按 id 取影片，改名之后仍然取得到', () => {
        const main = saveActor({ name: '改名主名' })
        upsertItem(movie('21', ['改名主名']))
        // 模拟补全改名：主名换掉，旧名进别名；items.actors 里的文本还是旧的
        saveActor({ id: main.id, name: '改名后主名', aliases: ['改名主名'] })
        expect(loadItemIdsForActors(getDb(), [main.id])).toEqual(['21'])
        // 用旧名字搜也还能找到这位
        expect(resolveActorIdsByName(getDb(), '改名主名')).toEqual([main.id])
    })

    it('同名不同人：署名相同，解析按资料最全的那条走（拆出来的档靠改名区分）', () => {
        const rich = saveActor({ name: '同名署名二', birthday: '1990-01-01', height: 160 })
        const empty = createActor('同名署名二')
        upsertItem(movie('23', ['同名署名二']))
        const [link] = loadItemActors(getDb(), '23')
        expect(link.actorId).toBe(rich.id)
        expect(link.creditName).toBe('同名署名二')
        expect(loadActorItemIds(getDb(), empty.id)).toEqual([])
    })
})

describe('items.actors 变成派生字段（v20 已删列）', () => {
    it('items 表已经没有 actors 列，读回来由关联表补上', () => {
        const cols = (getDb().prepare('PRAGMA table_info(items)').all() as unknown as { name: string }[]).map((col) => col.name)
        expect(cols).not.toContain('actors')
        upsertItem(movie('30', ['派生甲', '派生乙']))
        const loaded = loadMovies().find((item) => item.id === '30')!
        expect(loaded.actors).toEqual(['派生甲', '派生乙'])
    })

    it('署名顺序跟着 NFO 走：按影片里的先后排列', () => {
        upsertItem(movie('31', ['顺序乙', '顺序甲']))
        const loaded = loadMovies().find((item) => item.id === '31')!
        expect(loaded.actors).toEqual(['顺序乙', '顺序甲'])
    })

    it('用派生出来的 actors 写 NFO，演员不会丢', async () => {
        const folder = mkdtempSync(join(tmpdir(), 'vt-nfo-'))
        try {
            const item = movie('32', ['NFO甲', 'NFO乙']) as MovieListItem & { folder: string }
            item.folder = folder
            upsertItem(item)
            const loaded = loadMovies().find((row) => row.id === '32')!
            loaded.folder = folder
            await generateNfoFile(loaded)
            const xml = readFileSync(join(folder, `${loaded.code}.nfo`), 'utf8')
            expect(xml).toContain('NFO甲')
            expect(xml).toContain('NFO乙')
        } finally {
            rmSync(folder, { recursive: true, force: true })
        }
    })
})
