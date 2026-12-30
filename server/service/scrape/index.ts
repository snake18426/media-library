/** 整理流水线：逐部影片执行采集 → NFO → 图片 → 移动 → 清理。 */
import { globalState } from '../../libs/globalState.ts'
import { debug } from '../../utils/logger.ts'
import { generateNfoFile } from '../../libs/nfo.ts'
import { fetchMovieInfo } from '../scrape/1.fetchMetadata.ts'
import { createNfoFile, resolveMovieFolder } from '../scrape/2.createNfo.ts'
import { ensureFanart, ensureNfoFile, ensurePoster, isPosterAcceptable } from '../scrape/ensureImages.ts'
import { downloadFanart } from '../scrape/3.downloadFanart.ts'
import { downloadPoster } from '../scrape/4.downloadPoster.ts'
import { cropPosterFromFanart } from '../scrape/5.cropPoster.ts'
import { moveVideoFile } from '../scrape/6.moveVideo.ts'
import { deleteSourceFolder } from '../scrape/7.deleteSource.ts'
import { ensureExtras } from '../scrape/8.extras.ts'
import { existsSync } from 'fs'
import { basename, dirname, extname, join, resolve } from 'path'
import { copyFile, rename, readdir, rmdir, mkdir, stat, unlink } from 'fs/promises'
import { warmThumbs } from '../thumbs.ts'
import { wsMessages, sendToClients } from '../../libs/sendToClients.ts'
import { appendScrapeLog } from '../scrapeLog.ts'
import { upsertItem } from '../../db/items.ts'
import { loadItemFiles, replaceItemFiles } from '../../db/itemFiles.ts'
import { freeBase, imageName, useSubfolder, videoName } from '../../libs/movieLayout.ts'
import { getLibrary } from '../../db/libraries.ts'

/**
 * 强制重新刮削时把旧图挪到 .bak：
 * 直接删的话，一旦新图下载失败影片就没封面了；先在旁边备份，成功后清理，失败再挪回来。
 */
async function parkImage(folder: string, file: string): Promise<void> {
    const target = join(folder, file)
    if (!existsSync(target)) return
    await rename(target, `${target}.bak`).catch((): void => undefined)
}

async function restoreOrDropImages(movie: MovieListItem, keepNew: boolean): Promise<void> {
    for (const file of [imageName(movie, 'fanart'), imageName(movie, 'poster')]) {
        const live = join(movie.folder || '', file)
        const bak = `${live}.bak`
        if (!existsSync(bak)) continue
        if (keepNew && existsSync(live)) await unlink(bak).catch((): void => undefined)
        else if (!existsSync(live)) await rename(bak, live).catch((): void => undefined)
        else await unlink(bak).catch((): void => undefined)
    }
}

/** 把 from 目录的全部内容（含子目录）搬到 to；同名冲突保留目标、清掉来源 */
async function moveFolderContents(from: string, to: string): Promise<void> {
    const entries = await readdir(from).catch((): string[] => [])
    await mkdir(to, { recursive: true }).catch((): void => undefined)
    for (const name of entries) {
        const fromPath = join(from, name)
        const toPath = join(to, name)
        const info = await stat(fromPath).catch((): null => null)
        if (info?.isDirectory()) {
            await moveFolderContents(fromPath, toPath)
            await rmdir(fromPath).catch((): void => undefined)
            continue
        }
        if (existsSync(toPath)) {
            await unlink(fromPath).catch((): void => undefined)
            continue
        }
        await rename(fromPath, toPath).catch(async (): Promise<void> => {
            // 跨盘符 rename 会失败：退回复制 + 删除
            await copyFile(fromPath, toPath).catch((): void => undefined)
            await unlink(fromPath).catch((): void => undefined)
        })
    }
}

/** 目录已空（不含任何文件 / 子目录）才删除 */
async function removeEmptyDir(dir: string): Promise<void> {
    const rest = await readdir(dir).catch((): string[] => [])
    if (!rest.length) await rmdir(dir).catch((): void => undefined)
}

/** 搬家后把 item_files 里的探测路径整体改写到新目录（按文件名重挂，不管旧路径对不对） */
function remapStoredPaths(itemId: string, toDir: string): void {
    const files = loadItemFiles(itemId)
    if (!files.length) return
    const next = files.map((file) => ({ ...file, path: join(toDir, basename(file.path)) }))
    if (next.some((file, index) => file.path !== files[index].path)) replaceItemFiles(itemId, next)
}


/**
 * 扁平布局的「搬家 + 改名」：目录可能变（源目录 → 库目录），文件名前缀也可能变（模板改了）。
 * 逐类处理视频 / 分集 / NFO / 海报 / 背景图 / 剧照目录，目标已存在就跳过，绝不覆盖别人的文件。
 */
async function relocateFlatFiles(movie: MovieListItem, fromFolder: string, fromBase: string, toFolder: string): Promise<void> {
    const toBase = movie.fileBase || ''
    if (!fromBase || !toBase) return
    const ext = extname(movie.filePath || '') || movie.extension || '.mp4'
    const sameDir = resolve(fromFolder).toLowerCase() === resolve(toFolder).toLowerCase()

    const moves: [string, string][] = [
        [join(fromFolder, `${fromBase}${ext}`), join(toFolder, `${toBase}${ext}`)],
        [join(fromFolder, `${fromBase}.nfo`), join(toFolder, `${toBase}.nfo`)],
        [join(fromFolder, `${fromBase}-poster.jpg`), join(toFolder, `${toBase}-poster.jpg`)],
        [join(fromFolder, `${fromBase}-fanart.jpg`), join(toFolder, `${toBase}-fanart.jpg`)]
    ]
    for (let part = 1; part <= 5; part += 1) {
        moves.push([join(fromFolder, `${fromBase}-cd${part}${ext}`), join(toFolder, `${toBase}-cd${part}${ext}`)])
    }
    const extrasFrom = join(fromFolder, 'extrafanart', fromBase)
    if (existsSync(extrasFrom)) moves.push([extrasFrom, join(toFolder, 'extrafanart', toBase)])

    await mkdir(toFolder, { recursive: true }).catch((): void => undefined)
    for (const [from, to] of moves) {
        if (from === to || !existsSync(from)) continue
        if (!sameDir && existsSync(to)) continue
        await mkdir(dirname(to), { recursive: true }).catch((): void => undefined)
        await rename(from, to).catch((): void => undefined)
    }
    // 源目录搬空后清掉，避免留下空壳（只在确实搬到别处时做）
    if (!sameDir) await removeEmptyDir(fromFolder)
}

/**
 * 已归档影片重新刮削后的「搬家」：
 * 1. 先找家：folder 失效（Windows 曾把尾随空格目录建成 8.3 短名，DB 长路径在磁盘上找不到）
 *    就退回视频所在目录，再不行在父目录里按 <番号>.nfo 找真实目录；
 * 2. 按新资料重算目录名，名称变了就把视频 / NFO / 图片 / 剧照整屋搬过去，旧目录清空删除；
 * 3. item_files 探测路径与 movie.filePath 同步改写到新家。
 */
export async function relocateMovie(movie: MovieListItem, targetFolder: string): Promise<void> {
    const videoDir = movie.filePath ? dirname(movie.filePath) : ''
    let home = ''
    if (movie.folder && existsSync(movie.folder)) home = movie.folder
    else if (videoDir && existsSync(videoDir)) home = videoDir
    else if (videoDir) {
        const parent = dirname(videoDir)
        const hit = (await readdir(parent).catch((): string[] => [])).find((name) => existsSync(join(parent, name, `${movie.code}.nfo`)))
        if (hit) home = join(parent, hit)
    }
    if (home && movie.folder && movie.folder !== home && existsSync(movie.folder)) {
        // 历史遗留：folder 指向了别的目录，把里面的资料并回真正的家
        await moveFolderContents(movie.folder, home)
        await removeEmptyDir(movie.folder)
    }
    /*
     * 扁平布局：目录不会变（都是库目录），变的只有文件名前缀。
     * 先记下旧前缀，重新算一个（freeBase 会避开别人的同名文件），然后把整套文件改名。
     */
    const oldBase = !useSubfolder() && movie.filePath ? basename(movie.filePath, extname(movie.filePath)) : ''

    movie.folder = home || (await resolveMovieFolder(movie, targetFolder))
    const nextFolder = await resolveMovieFolder(movie, targetFolder)
    if (!useSubfolder()) {
        const before = oldBase || basename(movie.filePath || '', extname(movie.filePath || ''))
        const fromFolder = home || dirname(movie.filePath || '') || movie.folder
        movie.fileBase = movie.fileBase || freeBase(movie, targetFolder)
        movie.folder = targetFolder
        if (fromFolder) await relocateFlatFiles(movie, fromFolder, before, targetFolder)
        if (movie.filePath) {
            const ext = extname(movie.filePath) || '.mp4'
            movie.filePath = join(targetFolder, videoName(movie, ext))
            movie.fileName = basename(movie.filePath, ext)
        }
        remapStoredPaths(movie.id, targetFolder)
        return
    }
    if (nextFolder !== movie.folder) {
        if (existsSync(movie.folder)) await moveFolderContents(movie.folder, nextFolder)
        await removeEmptyDir(movie.folder)
        movie.folder = nextFolder
    }
    // 视频路径跟着新家走：文件卡片与播放 fallback 都读它，不更新就会一直显示旧目录
    if (movie.filePath && dirname(movie.filePath) !== movie.folder) {
        movie.filePath = join(movie.folder, basename(movie.filePath))
    }
    remapStoredPaths(movie.id, movie.folder)
}

/**
 * 整理流水线。每部影片独立成败：失败留在待整理列表，不进入已整理。
 * 按缺失项决定动作：已有 NFO 就跳过抓取，已有背景图就跳过下载，只缺封面时仅裁剪。
 * @param {object} 整理选项
 * @param {(阶段:string, 进度:number, 数据?:any)=>void} [更新进度]
 * @param {string} [taskId] 任务 id，用于刮削日志归类
 */
export async function scrape(
    scrapeOptions: ScrapeOptions & { source?: 'pending' | 'organized' | 'library' },
    updateProgress: ProgressUpdater = () => {},
    taskId = ''
): Promise<{ total: number; success: number; failure: number }> {
    /*
     * 整理 = 对已入库影片补资料与图片，可多次执行。
     * source：pending = 还没整理过的（organized = false）；library / organized = 全部已入库影片（重新刮削）
     */
    const source = scrapeOptions.source === 'pending' ? 'pending' : 'library'
    /*
     * 是否按模板重命名并归档：任务参数优先，没传就跟随设置。
     * 关掉时整理只补资料与图片 —— 视频不移动、目录名不改，NFO 直接写在片子的原目录。
     */
    const applyRename = scrapeOptions.applyRename ?? globalState.scrapeSettings.applyFolderRename
    /*
     * 删除原始文件夹依赖「重命名」：文件不搬走就删原目录，等于把片源一起删了。
     * 这里不看传进来的参数，直接按 applyRename 收口，旧任务或直接调接口都绕不过去。
     */
    const deleteSourceAfterMove = applyRename && Boolean(scrapeOptions.deleteSourceFolder)
    /*
     * 桶已废弃：已入库（含各库、有无码混放）就是一份 movies 列表，
     * 「重新刮削已整理」和「重新刮削库内影片」本是同一件事，走同一份数据。
     */
    const sourceList = source === 'pending' ? globalState.movies.filter((movie) => !movie.organized) : globalState.movies
    const list = sourceList.filter((m) => scrapeOptions.list.includes(m.id))
    /*
     * 落地目录按条目自己的库算：待整理扫描时就记下了 libraryId，
     * 多库混选时各回各库；没有归属（旧条目）才退回本次任务的 targetFolder。
     */
    const folderCache = new Map<number, string>()
    const targetFolderOf = (movie: MovieListItem): string => {
        const libraryId = movie.libraryId
        if (!libraryId) return scrapeOptions.targetFolder
        if (!folderCache.has(libraryId)) folderCache.set(libraryId, getLibrary(libraryId)?.folder || '')
        return folderCache.get(libraryId) || scrapeOptions.targetFolder
    }
    let success = 0
    let failure = 0

    for (let i = 0; i < list.length; i++) {
        const movie = list[i]
        const startedAt = Date.now()
        const report = (stage: string, progress: number) => {
            const totalProgress = Math.round(((i + progress / 100) / list.length) * 100)
            updateProgress(`${movie.code} · ${stage}`, totalProgress, movie)
            sendToClients(wsMessages.scraping, movie)
        }
        /** 进度推送 + 过程日志，两者始终同步，避免日志缺阶段 */
        const step = (stage: string, progress: number) => {
            report(stage, progress)
            appendScrapeLog({ taskId, code: movie.code, level: 'info', stage, message: `进入「${stage}」` })
        }

        try {
            appendScrapeLog({ taskId, code: movie.code, level: 'info', stage: '开始', message: '开始处理' })

            if (!movie.hasMetadata || scrapeOptions.forceRescrape) {
                step('采集资料', 10)
                // 抓取失败时不能把原有资料冲掉，先留一份快照
                const before = {
                    title: movie.title,
                    plot: movie.plot,
                    actors: movie.actors ? [...movie.actors] : [],
                    genres: movie.genres ? [...movie.genres] : []
                }
                try {
                    await fetchMovieInfo(movie, scrapeOptions.censoredSource, scrapeOptions.uncensoredSource, taskId)
                } catch (err) {
                    // 标题被清空说明这次一条有效资料都没拿到，恢复快照后继续抛
                    if (!movie.title && before.title) {
                        movie.title = before.title
                        movie.plot = before.plot
                        movie.actors = before.actors
                        movie.genres = before.genres
                    }
                    throw err
                }

                step('写入 NFO', 30)
                if (!applyRename) {
                    // 不重命名：就地写 NFO，目录沿用片子现在所在的位置
                    movie.folder = movie.folder || movie.sourceFolder || dirname(movie.filePath)
                    // 扁平布局下图片要贴着视频放：前缀取视频自己的名字，而不是重新按模板算
                    if (!useSubfolder() && movie.filePath) movie.fileBase = basename(movie.filePath, extname(movie.filePath))
                    await generateNfoFile(movie)
                } else if (source === 'pending') {
                    // 未整理：按命名模板规划新目录并写入 NFO
                    await createNfoFile(movie, targetFolderOf(movie))
                } else {
                    // 已归档影片：标题变了就整屋搬家（视频 / NFO / 图片 / 剧照），旧目录清掉
                    await relocateMovie(movie, targetFolderOf(movie))
                    await generateNfoFile(movie)
                }
                movie.hasMetadata = true
            } else {
                // 已有 NFO：沿用现有目录，缺 NFO 才补写，不重新抓取也不重写内容
                step('沿用已有资料', 30)
                if (!movie.folder) movie.folder = await resolveMovieFolder(movie, targetFolderOf(movie))
                await ensureNfoFile(movie)
            }

            if (scrapeOptions.forceRescrape && movie.folder) {
                // 重新刮削意味着「资料和图片都刷新」，旧图先挪开让下面重新下载
                await parkImage(movie.folder, imageName(movie, 'fanart'))
                await parkImage(movie.folder, imageName(movie, 'poster'))
            }

            step('准备背景图', 50)
            if (scrapeOptions.forceRescrape) {
                // 强制重刮时绕过「已存在就跳过 / 复用源目录」的捷径，直接下新图
                await downloadFanart(movie, true)
            } else {
                await ensureFanart(movie)
            }

            step('生成封面', 70)
            if (scrapeOptions.forceRescrape) {
                // 强制重刮：直接下新海报；没有海报地址 / 下载失败 / 规格不合格时退回从新背景图裁剪
                let posterOk = false
                if (movie.posterUrl) {
                    try {
                        await downloadPoster(movie, true)
                        posterOk = await isPosterAcceptable(join(movie.folder, 'poster.jpg'))
                    } catch (err) {
                        console.warn(`海报下载失败，改用裁剪：${err instanceof Error ? err.message : err}`)
                    }
                }
                if (!posterOk) await cropPosterFromFanart(movie)
            } else {
                await ensurePoster(movie)
            }

            if (source === 'pending' && applyRename) {
                step('移动文件', 90)
                await moveVideoFile(movie, targetFolderOf(movie))

                if (deleteSourceAfterMove) {
                    await deleteSourceFolder(movie)
                }
            }

            // 剧照 / 女优头像：放在移动之后，目录位置已确定；失败不影响整理结果
            const galleryCount = movie.gallery?.length || 0
            const avatarCount = movie.actorAvatars?.filter((actor) => actor.avatarUrl).length || 0
            if (scrapeOptions.forceRescrape && movie.folder) {
                await restoreOrDropImages(movie, true)
                await warmThumbs([movie]).catch((): void => undefined)
            }

            step('下载剧照与头像', 95)
            await ensureExtras(movie).catch((err) => {
                console.warn(`附加图片处理失败：${err instanceof Error ? err.message : err}`)
            })
            if (galleryCount || avatarCount) {
                appendScrapeLog({ taskId, code: movie.code, level: 'info', stage: '附加图片', message: `剧照 ${galleryCount} 张 · 女优头像 ${avatarCount} 个` })
            }
            // 整理流程会把两张图补齐并写入目标目录，同步标记，避免已整理列表仍显示占位
            movie.hasPoster = true
            movie.hasFanart = true
            movie.hasImages = true
            movie.organized = true
            success += 1
            // 整理成功就打上「已整理」，同一条记录原地更新（扫描时已经入库过了）
            movie.organized = true
            upsertItem(movie)
            const seconds = ((Date.now() - startedAt) / 1000).toFixed(1)
            appendScrapeLog({ taskId, code: movie.code, level: 'info', stage: '完成', message: `整理完成，用时 ${seconds}s` })
            debug(`${movie.code} 完成`)
        } catch (err) {
            failure += 1
            const message = err instanceof Error ? err.message : String(err)
            console.error(`${movie.code} 出错：`, err)
            movie.scrapeError = message
            if (scrapeOptions.forceRescrape && movie.folder) {
                // 新图没下成，把旧图放回去，至少还有封面
                await restoreOrDropImages(movie, false)
            }
            appendScrapeLog({ taskId, code: movie.code, level: 'error', stage: '失败', message })
        }
        report('完成', 100)
    }

    /*
     * 落库：整理过的条目在上面已逐条 upsert（只写真正变了的那些），
     * 这里不再整表覆盖 —— 一次整理几百部片，重写 1500 行没有必要。
     */

    appendScrapeLog({
        taskId,
        code: '',
        level: failure ? 'warn' : 'info',
        stage: '任务结束',
        message: `共 ${list.length} 部，成功 ${success}，失败 ${failure}`
    })
    return { total: list.length, success: success, failure: failure }
}
