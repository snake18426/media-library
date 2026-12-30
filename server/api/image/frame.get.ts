/**
 * 播放进度截图：从视频指定时间点抽一帧，作为「历史」列表的缩略图。
 *
 * 缓存策略（data/thumbs/frame/）：
 *  - 一部片（一个分集）只保留一张进度帧：进度走到新的 5 秒桶就覆盖旧帧，
 *    并用同名 .json 记录桶位；不再按历史进度点 / 宽度累积多张。
 *  - exact=1 是选帧对话框里的临时预览，不落盘：抽完即返，用完即删。
 * ffmpeg 不可用（或抽帧失败）时返回 404，前端回退到背景图。
 */
import { access, mkdir, readFile, rm, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { resolveFfmpeg } from '../../libs/ffmpeg.ts'
import { resolveVideoParts } from '../../libs/videoFile.ts'
import { frameDir } from '../../service/thumbs.ts'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** 默认宽度：历史列表的缩略图够用 */
const FRAME_WIDTH = 640
/** 时间点按 5 秒取整：进度条小幅拖动不会反复抽帧 */
const STEP = 5

/*
 * 抽帧限流：历史页一屏会同时要十几张图，同时开十几个 ffmpeg 会互相抢资源、
 * 大量请求直接失败。这里限到 2 路并发，其余排队。
 */
let running = 0
const waiting: (() => void)[] = []
const CONCURRENCY = 2

const acquire = async (): Promise<void> => {
    if (running < CONCURRENCY) {
        running += 1
        return
    }
    await new Promise<void>((resolve) => waiting.push(resolve))
    running += 1
}

const release = (): void => {
    running = Math.max(0, running - 1)
    const next = waiting.shift()
    if (next) next()
}

export default defineEventHandler(async (event) => {
    const query = getQuery(event)
    const key = String(query.key || '')
    const rawTime = Number(query.t) || 0
    const partIndex = Number(query.part) || 0
    /*
     * 选帧做背景图时要知道「任意一帧」：exact=1 表示不按 5 秒取整，
     * w 用来要更大的一帧（默认 640 给历史缩略图，够小够快）。
     */
    const exact = String(query.exact) === '1'
    const width = Math.min(1920, Math.max(240, Number(query.w) || FRAME_WIDTH))
    if (!key) return sendNoContent(event, 400)

    const movie = findMovieByRef(key)
    if (!movie) {
        console.warn('[frame] 找不到影片', key)
        return sendNoContent(event, 404)
    }

    const parts = resolveVideoParts(movie)
    const part = parts[partIndex] || parts[0]
    if (!part?.filePath) {
        console.warn('[frame] 找不到文件', key, parts.length)
        return sendNoContent(event, 404)
    }

    const ffmpeg = resolveFfmpeg()
    if (!ffmpeg) {
        console.warn('[frame] 没有 ffmpeg')
        return sendNoContent(event, 404)
    }

    const seconds = exact ? Math.max(0, Math.round(rawTime * 10) / 10) : Math.max(0, Math.round(rawTime / STEP) * STEP)

    /* ---------- exact：选帧临时预览，写系统临时目录，用完即删 ---------- */
    if (exact) {
        const tempPath = join(tmpdir(), `ml-frame-${randomUUID()}.jpg`)
        await acquire()
        try {
            await execFileAsync(
                ffmpeg,
                [
                    '-ss', String(seconds),
                    '-i', part.filePath,
                    '-frames:v', '1',
                    '-vf', `scale=${width}:-2`,
                    '-q:v', '4',
                    '-update', '1',
                    '-y', tempPath
                ],
                { timeout: 40_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }
            )
            const info = await stat(tempPath).catch((): null => null)
            if (!info || info.size === 0) return sendNoContent(event, 404)
            setHeader(event, 'Content-Type', 'image/jpeg')
            setHeader(event, 'Cache-Control', 'no-store')
            return readFile(tempPath)
        } catch (err) {
            const detail = err as { stderr?: string | Buffer }
            const stderr = detail?.stderr ? String(detail.stderr).slice(-200) : ''
            console.warn(`选帧预览抽取失败（${movie.code || movie.id} @${seconds}s）：${err instanceof Error ? err.message.slice(0, 100) : err} ${stderr}`)
            return sendNoContent(event, 404)
        } finally {
            release()
            await rm(tempPath, { force: true }).catch((): void => undefined)
        }
    }

    /* ---------- 进度帧：每片每分集一张，进度桶变了就覆盖 ---------- */
    const cachePath = join(frameDir, `${movie.id}-${partIndex}.jpg`)
    const metaPath = cachePath.replace(/\.jpg$/, '.json')

    // 侧车记录当前桶位：桶位一致才复用旧帧，否则重新抽帧覆盖
    const meta = await access(metaPath).then(async () => JSON.parse(await readFile(metaPath, 'utf8')) as { seconds?: number }).catch((): { seconds?: number } => ({}))
    if (meta.seconds === seconds) {
        const cached = await access(cachePath).catch((): null => null)
        if (cached) {
            const info = await stat(cachePath).catch((): null => null)
            if (info && info.size > 0) {
                setHeader(event, 'Content-Type', 'image/jpeg')
                setHeader(event, 'Cache-Control', 'private, max-age=86400')
                return readFile(cachePath)
            }
        }
    }

    await mkdir(frameDir, { recursive: true })
    await acquire()
    try {
        await execFileAsync(
            ffmpeg,
            [
                '-ss', String(seconds),
                '-i', part.filePath,
                '-frames:v', '1',
                '-vf', `scale=${FRAME_WIDTH}:-2`,
                '-q:v', '4',
                '-update', '1',
                '-y', cachePath
            ],
            { timeout: 40_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }
        )
        await writeFile(metaPath, JSON.stringify({ seconds }))
    } catch (err) {
        const detail = err as { stderr?: string | Buffer }
        const stderr = detail?.stderr ? String(detail.stderr).slice(-200) : ''
        // ffmpeg 有时图已经写出来了却以非 0 退出（image2 的告警），先看文件再决定算不算失败
        const written = await stat(cachePath).catch((): null => null)
        if (!written || written.size === 0) {
            console.warn(`播放截图抽取失败（${movie.code || movie.id} @${seconds}s）：${err instanceof Error ? err.message.slice(0, 100) : err} ${stderr}`)
            return sendNoContent(event, 404)
        }
    } finally {
        release()
    }

    // 抽帧可能落在视频末尾，ffmpeg 会产出 0 字节文件
    const info = await stat(cachePath).catch((): null => null)
    if (!info || info.size === 0) return sendNoContent(event, 404)

    setHeader(event, 'Content-Type', 'image/jpeg')
    setHeader(event, 'Cache-Control', 'private, max-age=86400')
    return readFile(cachePath)
})
