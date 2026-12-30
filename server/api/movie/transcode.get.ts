/**
 * 实时串流接口：把任意容器转成 fragmented MP4，边转边发。
 * 能只重封装（-c:v copy）时优先 remux，省掉整段视频编码；否则完整转码。
 * 前端统一用 MSE 消费，拖进度条时带 t 参数重新起流；audio 指定音轨序号。
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { PassThrough } from 'stream'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { resolveVideoParts } from '../../libs/videoFile.ts'
import { resolveMediaFile } from '../../libs/securePath.ts'
import { globalState } from '../../libs/globalState.ts'
import { createTranscodeLogger, type TranscodeLogger } from '../../libs/transcodeLog.ts'
import {
    MAX_TRANSCODE_SESSIONS,
    acquireTranscodeSession,
    unregisterTranscodeSession,
    updateTranscodeSession
} from '../../libs/transcodeSessions.ts'
import {
    buildRemuxArgs,
    buildTranscodeArgs,
    canHardwareDecode,
    detectEncoders,
    planPlayback,
    probeVideoAsync,
    resolveAudioTrack,
    resolveEncoder,
    resolveFfmpeg,
    transcodeAvailable,
    TRANSCODE_PROFILES,
    type EncoderId,
    type TranscodeQuality
} from '../../libs/ffmpeg.ts'

/** 启动一路 ffmpeg，等到第一段输出才算成功 */
interface StartedSession {
    child: ChildProcessWithoutNullStreams
    output: PassThrough
    encoder: EncoderId
}

const normalizeQuality = (value: unknown): TranscodeQuality => (typeof value === 'string' && value in TRANSCODE_PROFILES ? (value as TranscodeQuality) : 'medium')
/** 允许的转码高度：0 原画、1080 / 720 / 480；没传就跟着设置走 */
const ALLOWED_HEIGHTS = new Set([0, 1080, 720, 480])
const normalizeHeight = (value: unknown): number => {
    if (value === undefined || value === null || value === '') return globalState.playbackSettings.maxHeight
    const height = Math.trunc(Number(value))
    return ALLOWED_HEIGHTS.has(height) ? height : globalState.playbackSettings.maxHeight
}

/** 日志里展示完整命令时给含空格 / 引号的参数加引号（不追求严格 shell 转义） */
const formatArgs = (args: string[]): string => args.map((arg) => (/[\s"']/.test(arg) ? JSON.stringify(arg) : arg)).join(' ')

/** 起一路编码：等到 readable 再返回，失败时把 ffmpeg 的 stderr 带出来 */
function startEncoder(ffmpeg: string, args: string[], encoder: EncoderId, logger?: TranscodeLogger, label = encoder): Promise<{ session?: StartedSession; error?: string }> {
    const startedAt = Date.now()
    logger?.section(`编码器 ${label} 启动`)
    logger?.line(`命令: ${ffmpeg} ${formatArgs(args)}`)
    const child = spawn(ffmpeg, args, { windowsHide: true })
    // 输出先落到 PassThrough：既能在响应前探测首包，又不会因为旁听而丢数据
    const output = new PassThrough()
    child.stdout.pipe(output)

    let stderrTail = ''
    child.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString()).slice(-1200)
        logger?.raw(chunk)
    })

    return new Promise((resolve) => {
        let timedOut = false
        const finish = (session?: StartedSession): void => {
            clearTimeout(timer)
            output.removeListener('readable', onReadable)
            child.removeListener('error', onError)
            child.removeListener('exit', onExit)
            if (session) logger?.line(`编码器 ${label} 首包就绪，用时 ${Date.now() - startedAt}ms`)
            else logger?.line(`编码器 ${label} 启动失败（${timedOut ? '超时' : '退出'}），用时 ${Date.now() - startedAt}ms：${stderrTail.trim().slice(0, 500) || '无 stderr'}\n`)
            resolve(session ? { session } : { error: stderrTail.trim() || '编码器启动失败' })
        }
        const onReadable = (): void => finish({ child, output, encoder })
        const onError = (): void => finish()
        const onExit = (code: number | null): void => {
            if (code !== 0) finish()
        }
        const timer = setTimeout(() => {
            timedOut = true
            finish()
        }, 15000)

        // readable 只是旁听，不消费缓冲区，交给 sendStream 时数据仍然完整
        output.once('readable', onReadable)
        child.once('error', onError)
        child.once('exit', onExit)
    })
}

export default defineEventHandler(async (event) => {
    const { key, part, t, quality, audio } = getQuery(event)
    if (typeof key !== 'string' || !key) {
        setResponseStatus(event, 400)
        return { error: true, msg: '缺少影片标识' }
    }

    const movieInfo = findMovieByRef(key)
    if (!movieInfo) {
        setResponseStatus(event, 404)
        return { error: true, msg: '影片不存在' }
    }

    const parts = resolveVideoParts(movieInfo)
    if (!parts.length) {
        setResponseStatus(event, 404)
        return { error: true, msg: '找不到可播放的视频文件' }
    }
    const index = Number(part)
    const target = parts[Number.isFinite(index) && index >= 0 ? index : 0] ?? parts[0]

    const safePath = resolveMediaFile(target.filePath)
    if (!safePath) {
        setResponseStatus(event, 403)
        return { error: true, msg: '文件不在已注册媒体库目录内' }
    }

    if (!transcodeAvailable()) {
        setResponseStatus(event, 503)
        return { error: true, msg: '服务端未安装 ffmpeg，无法实时转码' }
    }
    // 先占名额再探测/起 ffmpeg：原来两个请求可能同时通过「数量 < 3」检查，实际起出第 4 路
    const profile = normalizeQuality(quality)
    const maxHeight = normalizeHeight(getQuery(event).height)
    const slot = acquireTranscodeSession({
        movieKey: key,
        movieId: movieInfo.id,
        title: movieInfo.title || String(movieInfo.id),
        partIndex: index,
        partLabel: target.label || '全片',
        mode: 'transcode',
        encoder: '',
        height: maxHeight,
        quality: profile
    })
    if (!slot) {
        setResponseStatus(event, 429)
        return {
            error: true,
            msg: `同时转码已达 ${MAX_TRANSCODE_SESSIONS} 路。到「控制台 → 任务 → 正在播放」关掉其他播放`
        }
    }

    const startSeconds = Math.max(0, Number(t) || 0)
    const audioOrdinal = Math.max(0, Math.trunc(Number(audio) || 0))
    const logger = await createTranscodeLogger({
        sessionId: slot.id,
        movieKey: key,
        movieId: movieInfo.id,
        title: movieInfo.title || String(movieInfo.id),
        partLabel: target.label || '全片',
        quality: profile,
        height: maxHeight
    })
    logger.line(`输入文件: ${safePath}`)
    logger.line(`请求参数: start=${startSeconds}s audio=${audioOrdinal} quality=${profile} height=${maxHeight || 'original'}`)
    let probe: Awaited<ReturnType<typeof probeVideoAsync>>
    try {
        probe = await probeVideoAsync(safePath)
    } catch (err) {
        logger.line(`ffprobe 失败：${err instanceof Error ? err.message : String(err)}`)
        logger.close('转码启动失败')
        unregisterTranscodeSession(slot.id)
        throw err
    }
    const ffmpeg = resolveFfmpeg() as string
    const plan = planPlayback(safePath, probe, audioOrdinal)
    const preferred = resolveEncoder(globalState.playbackSettings.encoder)
    // 首选硬件失败时先尝试其他可用硬件（如 QSV 失败换 VAAPI），每个编码器先试硬解再退回软解，最后回退 CPU
    const otherHardware = detectEncoders()
        .filter((item) => item.hardware && item.available && item.id !== preferred.id)
        .map((item) => item.id)
    const hardwareOrder: EncoderId[] = preferred.id === 'cpu' ? [] : [preferred.id, ...otherHardware]
    const attempts: { encoder: EncoderId; hwDecode: boolean; gpuScale: boolean }[] = []
    for (const encoder of hardwareOrder) {
        if (canHardwareDecode(encoder, probe.videoCodec)) {
            // 全 GPU：硬解 + GPU 缩放 + 硬编；需要已知源分辨率才能算缩放尺寸
            if (maxHeight === 0 || (probe.width > 0 && probe.height > 0)) attempts.push({ encoder, hwDecode: true, gpuScale: true })
            // 硬解但缩放留给 CPU（GPU 缩放滤镜不可用时兜底）
            attempts.push({ encoder, hwDecode: true, gpuScale: false })
        }
        attempts.push({ encoder, hwDecode: false, gpuScale: false })
    }
    attempts.push({ encoder: 'cpu', hwDecode: false, gpuScale: false })
    const attemptLabel = (attempt: { encoder: EncoderId; hwDecode: boolean; gpuScale: boolean }): string =>
        `${attempt.encoder}${attempt.gpuScale ? '(全GPU)' : attempt.hwDecode ? '(硬解)' : ''}`
    logger.line(
        `源信息: ${probe.width}x${probe.height} ${probe.videoCodec}/${probe.audioCodec} duration=${probe.duration}s；计划=${plan.mode}；编码器偏好=${globalState.playbackSettings.encoder}；首选=${preferred.id}；尝试顺序=${attempts.map(attemptLabel).join(' → ')}`
    )

    let session: StartedSession | null = null
    let lastError = ''
    /*
     * mode=remux：客户端明确要求「只换封装」。
     * 原画能直接播的片子用户手动开转码时走这条，省掉整段编码；
     * 音轨仍然只在 AAC 时 copy —— mp3 / ac3 塞进 fMP4 会被 MSE 拒收。
     */
    const audioTrack = resolveAudioTrack(probe, audioOrdinal)
    const audioCopy = Boolean(audioTrack) && audioTrack.codec === 'aac'
    const wantRemux = plan.mode === 'remux' || String(getQuery(event).mode || '') === 'remux'
    let usedMode: 'remux' | 'transcode' = wantRemux ? 'remux' : 'transcode'

    // 先试 remux：只换容器，不碰视频，CPU 占用接近于零
    if (wantRemux) {
        const args = buildRemuxArgs(safePath, startSeconds, probe.hasAudio, audioOrdinal, audioCopy, profile)
        const result = await startEncoder(ffmpeg, args, 'cpu', logger)
        if (result.session) session = result.session
        else {
            lastError = result.error || ''
            console.warn(`[remux] 失败，改为完整转码：${lastError.slice(0, 200)}`)
            logger.line(`remux 失败，改为完整转码：${lastError.slice(0, 300)}`)
            usedMode = 'transcode'
        }
    }

    if (!session) {
        for (const attempt of attempts) {
            const encoderId = attempt.encoder
            const args = buildTranscodeArgs(
                safePath,
                startSeconds,
                profile,
                probe.hasAudio,
                encoderId,
                audioOrdinal,
                false,
                maxHeight,
                probe.height,
                attempt.hwDecode,
                probe.width,
                attempt.gpuScale
            )
            const label = attemptLabel(attempt)
            const result = await startEncoder(ffmpeg, args, encoderId, logger, label)
            if (result.session) {
                session = result.session
                break
            }
            lastError = result.error || ''
            if (encoderId !== 'cpu') console.warn(`[transcode] ${label} 启动失败，尝试下一个编码器：${lastError.slice(0, 200)}`)
        }
    }

    if (!session) {
        logger.line(`所有编码器尝试失败：${lastError.slice(0, 500)}`)
        logger.close('转码启动失败')
        unregisterTranscodeSession(slot.id)
        setResponseStatus(event, 500)
        console.error(`[transcode] 失败：${lastError.slice(0, 400)}`)
        return { error: true, msg: lastError ? '转码失败，可能是文件损坏或编码不受支持' : '转码启动超时' }
    }

    const { child, output, encoder } = session
    const sessionStartedAt = Date.now()
    let bytes = 0
    // child.stdout 已被 pipe 接到 output；这里只是旁听同一份数据，不会抢走给客户端的流
    child.stdout.on('data', (chunk: Buffer) => {
        bytes += chunk.length
        updateTranscodeSession(slot.id, { bytes })
    })
    logger.line(`开始输出: 模式=${usedMode} 编码器=${encoder} 日志文件=${logger.file}`)
    let sessionLogDone = false
    const finishSessionLog = (code: number | null, signal: string | null): void => {
        if (sessionLogDone) return
        sessionLogDone = true
        logger.line(`ffmpeg 结束: code=${code} signal=${signal || ''} 输出字节=${bytes} 运行=${((Date.now() - sessionStartedAt) / 1000).toFixed(1)}s`)
        logger.close('转码会话结束')
    }
    child.once('close', (code, signal) => finishSessionLog(code, signal))
    // 极短的流可能在挂上监听前就已退出
    if (child.exitCode !== null || child.signalCode !== null) finishSessionLog(child.exitCode, child.signalCode)
    child.once('error', (err) => {
        logger.line(`ffmpeg 进程错误：${err.message}`)
        logger.close('ffmpeg 进程错误')
    })

    let released = false
    /** 释放：结束 ffmpeg 并让出并发名额；重复调用只生效一次 */
    const release = (): void => {
        if (released) return
        released = true
        unregisterTranscodeSession(slot.id)
        try {
            child.kill('SIGKILL')
        } catch {
            // 进程已退出
        }
    }

    // 名额在起流前就占住了，这里把「启动中」换成真实会话信息并接上主动关闭
    updateTranscodeSession(slot.id, {
        starting: false,
        mode: usedMode,
        encoder,
        height: maxHeight,
        quality: profile,
        close: () => release()
    })

    /*
     * 客户端断开时 ffmpeg 会阻塞在写管道上，单靠 res close 有时拿不到事件
     * （连接被 abort、或数据还没写到失败点）。再挂一层 socket close 兜底。
     */
    child.on('exit', release)
    child.on('error', release)
    /*
     * 客户端断开就释放名额。
     * 只监听响应 / Request 的中断信号：Node 16+ 的 IncomingMessage 在请求体读完时
     * 就会触发 close，挂在 req 上会导致刚开始推流就把 ffmpeg 杀掉。
     * Nitro v3 的 h3-v1 兼容层在无 Node 运行时时，res 是个不带 on() 的桥接对象，
     * 所以全部用可选调用；标准 Request.signal 是所有运行时都有的断线信号。
     */
    const requestSignal = (event.req as Request | undefined)?.signal
    if (requestSignal && !requestSignal.aborted) requestSignal.addEventListener('abort', release, { once: true })
    else if (requestSignal?.aborted) release()
    const nodeRes = event.node?.res as unknown as {
        on?: (event: string, listener: () => void) => void
        socket?: { on?: (event: string, listener: () => void) => void }
    }
    nodeRes?.on?.('close', release)
    nodeRes?.on?.('error', release)
    nodeRes?.socket?.on?.('close', release)

    setHeader(event, 'Content-Type', 'video/mp4')
    // 每一段流都不同，不允许缓存；也不声明支持 Range（定位靠 t 参数重新起流）
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'X-Transcode', '1')
    setHeader(event, 'X-Transcode-Mode', usedMode)
    setHeader(event, 'X-Transcode-Start', String(Math.floor(startSeconds)))
    setHeader(event, 'X-Transcode-Encoder', encoder)

    return sendStream(event, output)
})
