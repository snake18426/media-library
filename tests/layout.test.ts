/** 输出布局：每部一个子目录 / 整库平铺，两种模式下的目录、文件名与分集解析。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-layout-'))
process.env.NUXT_DB_PATH = join(root, 'library.db')

const { globalState } = await import('../server/libs/globalState.ts')
const { closeDb } = await import('../server/db/index.ts')
const { createNfoFile } = await import('../server/service/scrape/2.createNfo.ts')
const { moveVideoFile } = await import('../server/service/scrape/6.moveVideo.ts')
const { imageName, savedImageName, nfoName, extrasFolder, templateName, videoName } = await import('../server/libs/movieLayout.ts')
const { resolveVideoParts } = await import('../server/libs/videoFile.ts')
const { resolveItemImage } = await import('../server/libs/itemImage.ts')

const libraryDir = join(root, 'media')
const sourceDir = join(root, 'incoming')

/** 造一条待整理的影片：真文件 + 原始目录 */
const makeMovie = (code: string, title: string) => {
    mkdirSync(sourceDir, { recursive: true })
    const filePath = join(sourceDir, `${code}${title ? ' ' + title : ''}.mp4`)
    writeFileSync(filePath, Buffer.alloc(1024))
    return {
        id: code,
        uid: Number(code.replace(/\D/g, '')) || 1,
        code,
        title,
        actors: [],
        genres: [],
        releaseDate: '2024-01-01',
        filePath,
        fileName: `${code}${title ? ' ' + title : ''}`,
        extension: '.mp4',
        sourceFolder: sourceDir,
        folder: '',
        inSubfolder: true,
        hasPoster: false,
        hasFanart: false,
        hasMetadata: false,
        organized: false
    } as unknown as MovieListItem
}

beforeAll(() => {
    closeDb()
    mkdirSync(libraryDir, { recursive: true })
    globalState.scrapeSettings.folderNameTemplate = '$code $title'
    globalState.scrapeSettings.deleteSourceFolder = false
})

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

beforeEach(() => {
    // 每个用例都从干净的库目录开始，避免上一轮的占位影响 freeBase
    rmSync(libraryDir, { recursive: true, force: true })
    mkdirSync(libraryDir, { recursive: true })
})

describe('子目录模式（默认）', () => {
    it('目录名走模板，视频与 NFO 用番号，图片是公用的 fanart.jpg / poster.jpg', async () => {
        globalState.scrapeSettings.subfolderPerMovie = true
        const movie = makeMovie('ABC-123', '标题')
        expect(templateName(movie)).toBe('ABC-123 标题')

        await createNfoFile(movie, libraryDir)
        expect(movie.folder).toBe(join(libraryDir, 'ABC-123 标题'))
        expect(existsSync(join(movie.folder!, 'ABC-123.nfo'))).toBe(true)

        await moveVideoFile(movie, libraryDir)
        expect(existsSync(join(movie.folder!, 'ABC-123.mp4'))).toBe(true)
        expect(movie.filePath).toBe(join(movie.folder!, 'ABC-123.mp4'))

        expect(imageName(movie, 'fanart')).toBe('fanart.jpg')
        expect(nfoName(movie)).toBe('ABC-123.nfo')
        expect(extrasFolder(movie)).toBe(join(movie.folder!, 'extrafanart'))
    })
})

describe('扁平模式（subfolderPerMovie = false）', () => {
    it('全部落在库目录，文件名带模板名前缀', async () => {
        globalState.scrapeSettings.subfolderPerMovie = false
        const movie = makeMovie('ABC-124', '测试片')
        await createNfoFile(movie, libraryDir)
        expect(movie.folder).toBe(libraryDir)
        expect(movie.fileBase).toBe('ABC-124 测试片')
        expect(existsSync(join(libraryDir, 'ABC-124 测试片.nfo'))).toBe(true)

        await moveVideoFile(movie, libraryDir)
        expect(existsSync(join(libraryDir, 'ABC-124 测试片.mp4'))).toBe(true)
        expect(movie.filePath).toBe(join(libraryDir, 'ABC-124 测试片.mp4'))

        expect(imageName(movie, 'fanart')).toBe('ABC-124 测试片-fanart.jpg')
        expect(imageName(movie, 'poster')).toBe('ABC-124 测试片-poster.jpg')
        expect(extrasFolder(movie)).toBe(join(libraryDir, 'extrafanart', 'ABC-124 测试片'))
        expect(videoName(movie, '.mp4', 2)).toBe('ABC-124 测试片-cd2.mp4')
    })

    it('同名前缀不互相覆盖：第二部自动加番号', async () => {
        globalState.scrapeSettings.subfolderPerMovie = false
        globalState.scrapeSettings.folderNameTemplate = '同名影片'

        const first = makeMovie('AAA-001', '')
        await createNfoFile(first, libraryDir)
        await moveVideoFile(first, libraryDir)
        expect(first.fileBase).toBe('同名影片')

        const second = makeMovie('BBB-002', '')
        await createNfoFile(second, libraryDir)
        await moveVideoFile(second, libraryDir)

        // 第二部不能算出同名文件，否则视频 / NFO 会被覆盖
        expect(second.fileBase).not.toBe('同名影片')
        expect(second.fileBase).toBe('同名影片 (BBB-002)')
        expect(existsSync(join(libraryDir, '同名影片.mp4'))).toBe(true)
        expect(existsSync(join(libraryDir, '同名影片 (BBB-002).mp4'))).toBe(true)

        globalState.scrapeSettings.folderNameTemplate = '$code $title'
    })

    it('扁平布局写出的图片能按视频名反查回来', async () => {
        globalState.scrapeSettings.subfolderPerMovie = false
        const movie = makeMovie('DDD-004', '图片片')
        await createNfoFile(movie, libraryDir)
        await moveVideoFile(movie, libraryDir)
        // 按布局名写一张背景图，解析要以 filePath 的主干为线索找回来
        writeFileSync(join(libraryDir, `${movie.fileBase}-fanart.jpg`), Buffer.alloc(32))
        expect(resolveItemImage(movie, 'fanart')).toBe(join(libraryDir, `${movie.fileBase}-fanart.jpg`))
    })

    it('扁平布局下的分集能被解析出来（不是只认番号）', async () => {
        globalState.scrapeSettings.subfolderPerMovie = false
        const movie = makeMovie('CCC-003', '分集片')
        await createNfoFile(movie, libraryDir)
        await moveVideoFile(movie, libraryDir)
        // 造两个分集文件：名字主干来自模板，与番号无关
        const ext = '.mp4'
        writeFileSync(join(libraryDir, `CCC-003 分集片-cd1${ext}`), Buffer.alloc(64))
        writeFileSync(join(libraryDir, `CCC-003 分集片-cd2${ext}`), Buffer.alloc(64))
        movie.filePath = join(libraryDir, `CCC-003 分集片-cd1${ext}`)

        const parts = resolveVideoParts(movie)
        expect(parts.length).toBe(2)
        expect(parts.map((part) => part.label)).toEqual(['第 1 集', '第 2 集'])
    })
})

/** 已入库影片的手动换图：命名必须以影片自身布局为准，不跟随当前设置漂移 */
describe('手动换图命名（savedImageName）', () => {
    it('子目录布局的影片，即使当前设置改成扁平，仍写 fanart.jpg', () => {
        globalState.scrapeSettings.subfolderPerMovie = false
        const movie = makeMovie('SUB-001', '子目录片')
        movie.inSubfolder = true
        movie.folder = join(libraryDir, 'SUB-001 子目录片')
        movie.filePath = join(movie.folder, 'SUB-001.mp4')

        expect(savedImageName(movie, 'fanart')).toBe('fanart.jpg')
        expect(savedImageName(movie, 'poster')).toBe('poster.jpg')
    })

    it('扁平布局的影片，即使当前设置改成子目录，仍写「视频名-fanart.jpg」', () => {
        globalState.scrapeSettings.subfolderPerMovie = true
        const movie = makeMovie('FLAT-001', '扁平片')
        movie.inSubfolder = false
        movie.folder = libraryDir
        movie.filePath = join(libraryDir, '扁平布局真实名.mp4')

        expect(savedImageName(movie, 'fanart')).toBe('扁平布局真实名-fanart.jpg')
        expect(savedImageName(movie, 'poster')).toBe('扁平布局真实名-poster.jpg')
    })

    it('改过片名后仍用磁盘上的视频名做前缀，写入名能被读取端反查回来', () => {
        globalState.scrapeSettings.subfolderPerMovie = false
        globalState.scrapeSettings.folderNameTemplate = '$title'
        const movie = makeMovie('NAME-001', '旧片名')
        movie.inSubfolder = false
        movie.folder = libraryDir
        // 视频文件名是整理时定下的，后来片名改成了「新片名」
        movie.filePath = join(libraryDir, '旧片名.mp4')
        movie.title = '新片名'

        const written = savedImageName(movie, 'fanart')
        // 前缀取视频真实名，不是 drift 的模板名「新片名」
        expect(written).toBe('旧片名-fanart.jpg')

        writeFileSync(join(libraryDir, written), Buffer.alloc(32))
        expect(resolveItemImage(movie, 'fanart')).toBe(join(libraryDir, written))

        globalState.scrapeSettings.folderNameTemplate = '$code $title'
    })

    it('与 imageName 在「当前设置恰好匹配影片布局」时结果一致', () => {
        globalState.scrapeSettings.subfolderPerMovie = true
        const sub = makeMovie('SAME-1', '片')
        sub.inSubfolder = true
        sub.filePath = join(libraryDir, 'SAME-1.mp4')
        expect(savedImageName(sub, 'fanart')).toBe(imageName(sub, 'fanart'))

        globalState.scrapeSettings.subfolderPerMovie = false
        const flat = makeMovie('SAME-2', '片')
        flat.inSubfolder = false
        flat.fileBase = 'SAME-2 片'
        flat.filePath = join(libraryDir, 'SAME-2 片.mp4')
        expect(savedImageName(flat, 'poster')).toBe(imageName(flat, 'poster'))
    })
})
