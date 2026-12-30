/** SQLite 索引层：初始化、设置读写、条目持久化、影片库 CRUD。 */
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-db-'))
process.env.NUXT_DB_PATH = join(root, 'library.db')

const { closeDb, getDb } = await import('../server/db/index.ts')
const { readSetting, writeSetting, hasSetting } = await import('../server/db/settings.ts')
const { allocateUid, persistLibraryMovies, loadMovies, upsertItem, removeItem, purgeItem } = await import('../server/db/items.ts')
const { ensureDefaultCollection, setCollectionItem, listCollectionIdsOfItem } = await import('../server/db/collections.ts')
const { createLibrary, deleteLibrary, getLibrary, listLibraries, updateLibrary, LibraryError } = await import('../server/db/libraries.ts')
const { appendScrapeLog, clearScrapeLogs, listScrapeLogs } = await import('../server/service/scrapeLog.ts')
const { saveTask, loadTasks, clearTasks } = await import('../server/db/tasks.ts')
const { savePlayState, getPlayState, listPlayStates } = await import('../server/db/playState.ts')
const { replaceItemFiles, loadItemFiles } = await import('../server/db/itemFiles.ts')
const { globalState } = await import('../server/libs/globalState.ts')
const { canRebuildExecutor } = await import('../server/service/jobs/index.ts')

const mediaDir = join(root, 'media')
let baseLibId = 0
/** 大多数用例共用同一个库；路径放在临时目录下的 media 里，便于验证相对存储与改目录恢复 */
const baseLib = () => {
    if (!baseLibId) baseLibId = createLibrary({ name: '基础库', folder: mediaDir }).id
    return baseLibId
}

/** 造一条最小可用的条目 */
const movie = (id: string, over: Partial<MovieListItem> = {}): MovieListItem =>
    ({
        id,
        // md5 已移除：路径决定 uid，测试里给每条一个稳定路径
        filePath: join(mediaDir, id, `${id}.mp4`),
        sourceFolder: join(mediaDir, id),
        folder: join(mediaDir, id),
        title: `标题 ${id}`,
        code: `ABC-${id}`,
        libraryId: baseLib(),
        actors: ['演员甲'],
        genres: ['类别乙'],
        releaseDate: '2024-01-01',
        fileSize: 123,
        ...over
    }) as MovieListItem

beforeAll(() => {
    closeDb()
})

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

describe('数据库初始化', () => {
    it('建表并写入 schema 版本', () => {
        const db = getDb()
        const version = db.prepare('SELECT value FROM meta WHERE key = ?').get('schema_version') as { value: string }
        expect(Number(version.value)).toBeGreaterThanOrEqual(1)
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
        const names = tables.map((row) => row.name)
        expect(names).toContain('items')
        expect(names).toContain('libraries')
        expect(names).toContain('settings')
    })

    it('首次启动不预建媒体库，交给用户自己添加', () => {
        expect(listLibraries()).toEqual([])
    })
})

describe('设置存库', () => {
    it('写入后能按类型读回，且标记为已存在', () => {
        writeSetting('playback', { transcodeEnabled: true, quality: 'high', encoder: 'amf' })
        expect(hasSetting('playback')).toBe(true)
        expect(readSetting('playback', {} as PlaybackSettings).encoder).toBe('amf')
    })

    it('缺失时返回默认值，不抛错', () => {
        expect(readSetting('filenameReplaceRules', ['x'])).toEqual(['x'])
    })
})

describe('条目持久化', () => {
    it('整桶覆盖：写两条再写一条，旧条目被清掉', () => {
        const libId = baseLib()
        persistLibraryMovies(libId, [movie('a'), movie('b')])
        expect(loadMovies()).toHaveLength(2)
        persistLibraryMovies(libId, [movie('a')])
        const rows = loadMovies()
        expect(rows).toHaveLength(1)
        expect(rows[0].code).toBe('ABC-a')
    })

    it('字段完整往返：数组、布尔、日期都不丢', () => {
        const source = movie('c', { aiUncensored: true, chineseSubtitle: true, hasPoster: true, actors: ['甲', '乙'], genres: ['剧情'] })
        persistLibraryMovies(baseLib(), [source])
        const [loaded] = loadMovies()
        expect(loaded.actors).toEqual(['甲', '乙'])
        expect(loaded.genres).toEqual(['剧情'])
        expect(loaded.aiUncensored).toBe(true)
        expect(loaded.chineseSubtitle).toBe(true)
        expect(loaded.hasPoster).toBe(true)
        expect(loaded.releaseDate).toBe('2024-01-01')
    })

    it('路径按库根目录相对落库，读回还原为绝对路径', () => {
        const source = movie('rel')
        persistLibraryMovies(baseLib(), [source])
        const raw = getDb().prepare('SELECT file_path, folder, source_folder FROM items WHERE code = ?').get('ABC-rel') as {
            file_path: string
            folder: string
            source_folder: string
        }
        expect(raw.file_path).toBe('rel/rel.mp4')
        expect(raw.folder).toBe('rel')
        expect(raw.source_folder).toBe('rel')
        const loaded = loadMovies().find((item) => item.code === 'ABC-rel')
        expect(loaded?.filePath).toBe(join(mediaDir, 'rel', 'rel.mp4'))
        expect(loaded?.folder).toBe(join(mediaDir, 'rel'))
    })

    it('library_id 收紧为 NOT NULL，缺少归属的条目写不进去', () => {
        const column = (getDb().prepare('PRAGMA table_info(items)').all() as unknown as { name: string; notnull: number }[]).find((col) => col.name === 'library_id')
        expect(column?.notnull).toBe(1)
        expect(() => upsertItem(movie('nolib', { libraryId: undefined }))).toThrow('条目缺少所属媒体库')
    })

    it('单条 upsert 与删除', () => {
        const target = movie('d')
        upsertItem(target)
        expect(loadMovies().some((item) => item.id === target.id)).toBe(true)
        upsertItem(movie('d', { title: '改了标题' }))
        expect(loadMovies().find((item) => item.id === target.id)?.title).toBe('改了标题')
        // 同一路径第二次 upsert 必须复用同一个 uid，不能新增行
        expect(loadMovies().filter((item) => item.id === target.id).length).toBe(1)
        removeItem(target.id)
        expect(loadMovies().some((item) => item.id === target.id)).toBe(false)
    })
})

describe('影片库 CRUD', () => {
    it('新建、改名、删除', () => {
        const lib = createLibrary({ name: '测试库', folder: 'D:/Media/Test' })
        expect(lib.id).toBeGreaterThan(0)
        expect(lib.itemCount).toBe(0)

        const renamed = updateLibrary(lib.id, { name: '测试库 2' })
        expect(renamed.name).toBe('测试库 2')

        expect(deleteLibrary(lib.id)).toBe(true)
        expect(getLibrary(lib.id)).toBeNull()
    })

    it('库名重复时报错', () => {
        const lib = createLibrary({ name: '重名', folder: 'D:/A' })
        expect(() => createLibrary({ name: '重名', folder: 'D:/B' })).toThrow(LibraryError)
        deleteLibrary(lib.id)
    })

    it('目录为空时报错', () => {
        expect(() => createLibrary({ name: '空目录', folder: '  ' })).toThrow('库目录不能为空')
    })

    it('展示方式：默认竖版封面，可改为横版并持久化', () => {
        const lib = createLibrary({ name: '展示库', folder: 'D:/Media/View' })
        expect(lib.displayMode).toBe('poster')

        const asFanart = updateLibrary(lib.id, { displayMode: 'fanart' })
        expect(asFanart.displayMode).toBe('fanart')
        expect(getLibrary(lib.id)?.displayMode).toBe('fanart')

        // 非法值回落封面，不写坏数据
        expect(updateLibrary(lib.id, { displayMode: 'grid' as never }).displayMode).toBe('poster')

        // 只改名字时不要把展示方式带掉
        updateLibrary(lib.id, { displayMode: 'fanart' })
        expect(updateLibrary(lib.id, { name: '展示库 2' }).displayMode).toBe('fanart')
        deleteLibrary(lib.id)
    })
})

describe('刮削日志', () => {
    it('写入后可按任务与级别过滤，返回时间正序', () => {
        clearScrapeLogs()
        appendScrapeLog({ taskId: 't1', code: 'ABC-001', level: 'info', stage: '采集资料', message: '开始' })
        appendScrapeLog({ taskId: 't1', code: 'ABC-001', level: 'warn', stage: '生成封面', message: '封面偏小' })
        appendScrapeLog({ taskId: 't2', code: 'ABC-002', level: 'info', stage: '完成', message: '移动完成' })

        expect(listScrapeLogs()).toHaveLength(3)
        expect(listScrapeLogs({ taskId: 't1' })).toHaveLength(2)
        const warns = listScrapeLogs({ level: 'warn' })
        expect(warns).toHaveLength(1)
        expect(warns[0].message).toBe('封面偏小')

        const t1 = listScrapeLogs({ taskId: 't1' })
        expect(t1[0].message).toBe('开始')
        expect(t1[1].message).toBe('封面偏小')
        expect(t1[1].code).toBe('ABC-001')
    })

    it('清空后查不到记录', () => {
        clearScrapeLogs()
        expect(listScrapeLogs()).toHaveLength(0)
    })
})

describe('任务记录', () => {
    const task = (id: string, over: Partial<TaskRecord> = {}): TaskRecord => ({
        id,
        type: 'scan',
        params: { libraryId: 1, folder: 'D:/Media', kind: 'censored' },
        status: 'success',
        stage: 'done',
        progress: 100,
        retryCount: 0,
        error: null,
        createdAt: 1000,
        startedAt: 1000,
        finishedAt: 2000,
        ...over
    })

    it('写入后能按时间顺序读回，参数与统计不丢', () => {
        clearTasks()
        saveTask(task('t1'))
        saveTask(task('t2', { status: 'failure', error: '中断', stats: { total: 3, success: 2, failure: 1 }, createdAt: 2000 }))
        const list = loadTasks()
        expect(list.map((item) => item.id)).toEqual(['t1', 't2'])
        expect(list[1].params.folder).toBe('D:/Media')
        expect(list[1].stats?.success).toBe(2)
        expect(list[1].error).toBe('中断')
    })

    it('重启恢复后参数仍能重建执行器', () => {
        const [first] = loadTasks()
        expect(canRebuildExecutor(first)).toBe(true)
        const broken = { ...first, params: {} }
        expect(canRebuildExecutor(broken)).toBe(false)
    })
})

describe('播放进度', () => {
    it('同一影片不同分集各存一份，重复写入覆盖', () => {
        savePlayState({ itemId: 'movie-1', partIndex: 0, position: 120, duration: 3600 })
        savePlayState({ itemId: 'movie-1', partIndex: 1, position: 30, duration: 3000 })
        savePlayState({ itemId: 'movie-1', partIndex: 0, position: 180, duration: 3600, played: true })

        expect(getPlayState('movie-1', 0)?.position).toBe(180)
        expect(getPlayState('movie-1', 0)?.played).toBe(true)
        expect(getPlayState('movie-1', 1)?.position).toBe(30)
        expect(listPlayStates('movie-1')).toHaveLength(2)
        expect(getPlayState('nope', 0)).toBeNull()
    })
})

describe('多库隔离', () => {
    it('扫描一个库不会清掉同桶里另一个库的条目', () => {
        const folderA = join(root, 'libA')
        const folderB = join(root, 'libB')
        const libA = createLibrary({ name: '库A', folder: folderA })
        const libB = createLibrary({ name: '库B', folder: folderB })
        const itemA = (id: string) => movie(id, { libraryId: libA.id, filePath: join(folderA, `${id}.mp4`), folder: folderA, sourceFolder: folderA })
        const itemB = (id: string) => movie(id, { libraryId: libB.id, filePath: join(folderB, `${id}.mp4`), folder: folderB, sourceFolder: folderB })
        persistLibraryMovies(libA.id, [itemA('a1')])
        persistLibraryMovies(libB.id, [itemB('b1')])

        // 再扫一次库A，只留下新结果，库B的记录必须还在
        persistLibraryMovies(libA.id, [itemA('a2')])
        const rows = loadMovies().filter((row) => row.libraryId === libA.id || row.libraryId === libB.id)
        const codes = rows.map((row) => row.code).sort()
        expect(codes).toEqual(['ABC-a2', 'ABC-b1'])
        expect(rows.find((row) => row.code === 'ABC-b1')?.libraryId).toBe(libB.id)

        deleteLibrary(libA.id)
        deleteLibrary(libB.id)
    })

    it('删除库时同步清理该库条目及其关联数据', () => {
        const folder = join(root, 'lib-delete')
        const lib = createLibrary({ name: '待删库', folder })
        const item = movie('del1', { libraryId: lib.id, filePath: join(folder, 'del1', 'del1.mp4'), folder: join(folder, 'del1'), sourceFolder: join(folder, 'del1') })
        persistLibraryMovies(lib.id, [item])
        const target = loadMovies().find((row) => row.code === 'ABC-del1') as MovieListItem
        replaceItemFiles(target.id, [
            {
                partIndex: 0,
                label: '全片',
                path: target.filePath,
                size: 1,
                mtime: 1,
                duration: 1,
                width: 1920,
                height: 1080,
                bitrate: 1,
                container: '.mp4',
                videoCodec: 'h264',
                audioCodec: 'aac',
                hasAudio: true,
                audioTracks: [],
                subtitleTracks: [],
                probedAt: Date.now()
            }
        ])
        savePlayState({ itemId: target.id, partIndex: 0, position: 10, duration: 100 })
        const collectionId = ensureDefaultCollection()
        setCollectionItem(collectionId, target.id, true)
        globalState.movies = loadMovies()

        expect(deleteLibrary(lib.id)).toBe(true)
        expect(loadMovies().some((row) => row.id === target.id)).toBe(false)
        expect(globalState.movies.some((row) => row.id === target.id)).toBe(false)
        expect(getPlayState(target.id)).toBeNull()
        expect(listCollectionIdsOfItem(target.id)).toEqual([])
        expect(loadItemFiles(target.id)).toEqual([])
        expect(getDb().prepare('SELECT COUNT(*) AS c FROM item_files WHERE item_id = ?').get(target.id)).toEqual({ c: 0 })
    })

    it('修改库目录后条目与分集路径按新目录解析，不需要重扫', () => {
        const oldFolder = join(root, 'move-old')
        const newFolder = join(root, 'move-new')
        const lib = createLibrary({ name: '移动库', folder: oldFolder })
        const item = movie('m1', {
            libraryId: lib.id,
            filePath: join(oldFolder, 'ABC-001', 'ABC-001.mp4'),
            folder: join(oldFolder, 'ABC-001'),
            sourceFolder: join(oldFolder, 'ABC-001')
        })
        persistLibraryMovies(lib.id, [item])
        const target = loadMovies().find((row) => row.code === 'ABC-m1') as MovieListItem
        replaceItemFiles(target.id, [
            {
                partIndex: 0,
                label: '全片',
                path: join(oldFolder, 'ABC-001', 'ABC-001.mp4'),
                size: 1,
                mtime: 1,
                duration: 1,
                width: 1920,
                height: 1080,
                bitrate: 1,
                container: '.mp4',
                videoCodec: 'h264',
                audioCodec: 'aac',
                hasAudio: true,
                audioTracks: [],
                subtitleTracks: [],
                probedAt: Date.now()
            }
        ])
        globalState.movies = loadMovies()
        expect(loadItemFiles(target.id)[0].path).toBe(join(oldFolder, 'ABC-001', 'ABC-001.mp4'))

        updateLibrary(lib.id, { folder: newFolder })

        const raw = getDb().prepare('SELECT file_path, folder FROM items WHERE id = ?').get(target.id) as { file_path: string; folder: string }
        expect(raw.file_path).toBe('ABC-001/ABC-001.mp4')
        expect(raw.folder).toBe('ABC-001')
        const moved = loadMovies().find((row) => row.id === target.id) as MovieListItem
        expect(moved.filePath).toBe(join(newFolder, 'ABC-001', 'ABC-001.mp4'))
        expect(moved.folder).toBe(join(newFolder, 'ABC-001'))
        expect(loadItemFiles(target.id)[0].path).toBe(join(newFolder, 'ABC-001', 'ABC-001.mp4'))
        expect(globalState.movies.find((row) => row.id === target.id)?.filePath).toBe(join(newFolder, 'ABC-001', 'ABC-001.mp4'))
        deleteLibrary(lib.id)
    })
})

describe('彻底删除条目', () => {
    it('连带清掉播放进度与片单成员', () => {
        const target = movie('purge1')
        upsertItem(target)
        expect(loadMovies().some((item) => item.id === target.id)).toBe(true)

        savePlayState({ itemId: target.id, position: 42, duration: 120 })
        expect(getPlayState(target.id)?.position).toBe(42)

        const collectionId = ensureDefaultCollection()
        setCollectionItem(collectionId, target.id, true)
        expect(listCollectionIdsOfItem(target.id)).toContain(collectionId)

        purgeItem(target.id)

        expect(loadMovies().some((item) => item.id === target.id)).toBe(false)
        expect(loadMovies().some((item) => item.id === target.id)).toBe(false)
        expect(getPlayState(target.id)).toBeNull()
        expect(listCollectionIdsOfItem(target.id)).toEqual([])
    })
})

describe('uid 分配（扫描时整批先分配、后落库）', () => {
    it('连续为新文件分配 uid 必须各不相同', () => {
        const ids = ['/media/new-a.mp4', '/media/new-b.mp4', '/media/new-c.mp4'].map((file) => allocateUid(file))
        expect(new Set(ids).size).toBe(3)
    })

    it('同一路径重复分配沿用原 uid', () => {
        const first = allocateUid('/media/new-a.mp4')
        const again = allocateUid('/media/new-a.mp4')
        expect(again).toBe(first)
    })

    it('不同库里相同的相对路径是不同的文件，分到不同 uid', () => {
        const libA = createLibrary({ name: 'uid库A', folder: join(root, 'uidA') })
        const libB = createLibrary({ name: 'uid库B', folder: join(root, 'uidB') })
        const first = allocateUid(join(libA.folder, 'ABC-999.mp4'), libA.id, libA.folder)
        const second = allocateUid(join(libB.folder, 'ABC-999.mp4'), libB.id, libB.folder)
        expect(second).not.toBe(first)
        deleteLibrary(libA.id)
        deleteLibrary(libB.id)
    })
})

describe('整理标记（organized）', () => {
    it('扫描入库是未整理，整理成功后标记已整理，再整理不会重复写入', () => {
        const target = movie('flow1')
        const libId = baseLib()
        persistLibraryMovies(libId, [target])
        // 落库时 uid 由文件路径分配，这里按番号找（id 会被改写成 uid）
        const find = () => loadMovies().find((item) => item.code === 'ABC-flow1')
        expect(find()?.organized).toBeFalsy()

        // 整理成功：同一条记录原地打标记（scrape 里就是这样）
        const persisted = find() as MovieListItem
        persisted.organized = true
        upsertItem(persisted)
        expect(find()?.organized).toBe(true)

        // 再次整理：仍是一条记录，标记不会回退
        upsertItem(persisted)
        expect(loadMovies().filter((item) => item.code === 'ABC-flow1').length).toBe(1)
        expect(find()?.organized).toBe(true)
    })
})
