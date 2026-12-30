/**
 * ffmpeg / ffprobe 定位与探测。
 * 优先用环境变量指定的路径，其次用项目内置的 ffmpeg-static / ffprobe-static，
 * 最后退回 PATH 里的可执行文件；三者都没有时返回 null，由接口给出明确提示。
 */
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const isWindows = process.platform === 'win32'
const binaryExt = isWindows ? '.exe' : ''

/** 探测结果缓存：按「路径 + 修改时间 + 大小」失效，避免每次播放都跑 ffprobe */
const probeCache = new Map<string, { stamp: string; probe: VideoProbe }>()

/** execFile 的 promise 版（promisify 在 execFile 的重载上会退化成 0 参数，类型不可用） */
const execFileAsync = (file: string, args: string[], options: { timeout?: number; maxBuffer?: number; windowsHide?: boolean }): Promise<{ stdout: string }> =>
    new Promise((resolve, reject) => {
        execFile(file, args, options, (err, stdout) => {
            if (err) reject(err)
            else resolve({ stdout: String(stdout ?? '') })
        })
    })
/** 二进制路径解析只做一次；装好 ffmpeg 后重启进程即可生效 */
let resolvedFfmpeg: string | null | undefined
let resolvedFfprobe: string | null | undefined

export interface VideoProbe {
    /** 时长（秒）；探测失败为 0 */
    duration: number
    width: number
    height: number
    /** 视频编码，例如 h264 / hevc */
    videoCodec: string
    /** 音频编码，例如 aac / ac3；无音轨为空串 */
    audioCodec: string
    hasAudio: boolean
    /** 整体码率（bps） */
    bitrate: number
    /** 全部轨道（音轨 / 字幕用）；老调用方可以不带 */
    tracks?: TrackInfo[]
    /** 音频轨数量，界面据此决定是否显示音轨菜单 */
    audioTrackCount?: number
}

/** 容器内的一条轨道；ordinal 是同类轨道序号，对应 ffmpeg 的 a:0 / s:0 */
export interface TrackInfo {
    /** ffprobe 的 stream index */
    index: number
    ordinal: number
    type: 'video' | 'audio' | 'subtitle'
    codec: string
    /** 语言标签（可能为空） */
    language: string
    /** 轨道标题（可能为空） */
    title: string
    /** 声道数，仅音频有 */
    channels: number
    /** 图片字幕（PGS / VobSub）无法转 VTT */
    bitmap: boolean
    /** 容器标记的默认轨 */
    default: boolean
}

/** 播放方式：直连 / 只重封装 / 完整转码 */
export type PlaybackMode = 'direct' | 'remux' | 'transcode'

export interface PlaybackPlan {
    mode: PlaybackMode
    /** 视频是否直接 copy（remux / 部分直连） */
    videoCopy: boolean
    /** 音频是否直接 copy */
    audioCopy: boolean
}

export type TranscodeQuality = 'high' | 'medium' | 'low'

/** 画质档位：高度上限 + CRF（数值越小越清晰、体积越大） */
/** 画质档位只管量化与音频码率；分辨率由播放设置里的 maxHeight 单独决定 */
export const TRANSCODE_PROFILES: Record<TranscodeQuality, { crf: number; audioBitrate: string }> = {
    high: { crf: 20, audioBitrate: '192k' },
    medium: { crf: 23, audioBitrate: '160k' },
    low: { crf: 27, audioBitrate: '128k' }
}

/** PATH 里的可执行文件是否可用 */
function commandExists(command: string): boolean {
    try {
        execFileSync(command, ['-version'], { stdio: 'ignore', timeout: 8000, windowsHide: true })
        return true
    } catch {
        return false
    }
}

function firstExisting(candidates: string[]): string | null {
    for (const candidate of candidates) {
        try {
            if (candidate && fs.existsSync(candidate)) return candidate
        } catch {
            // 路径非法时跳过
        }
    }
    return null
}

/** ffmpeg-static 的二进制位置（含 bun / npm 布局与 .output 产物内路径） */
function bundledFfmpeg(): string | null {
    const root = process.cwd()
    return firstExisting([
        path.join(root, 'node_modules', 'ffmpeg-static', `ffmpeg${binaryExt}`),
        path.join(root, 'node_modules', '.bin', `ffmpeg${binaryExt}`),
        // Nitro traceInclude 会把二进制拷进产物，仅部署 .output 时从这里取
        path.join(root, '.output', 'server', 'node_modules', 'ffmpeg-static', `ffmpeg${binaryExt}`)
    ])
}

/** ffprobe-static 把二进制放在 bin/<platform>/<arch>/ 下 */
function bundledFfprobe(): string | null {
    const root = process.cwd()
    const platform = process.platform
    const arch = process.arch
    const relative = path.join('node_modules', 'ffprobe-static', 'bin', platform, arch, `ffprobe${binaryExt}`)
    return firstExisting([
        path.join(root, relative),
        path.join(root, 'node_modules', 'ffprobe-static', 'bin', platform, 'x64', `ffprobe${binaryExt}`),
        path.join(root, '.output', 'server', relative)
    ])
}

export function resolveFfmpeg(): string | null {
    if (resolvedFfmpeg !== undefined) return resolvedFfmpeg
    const fromEnv = process.env.FFMPEG_PATH
    resolvedFfmpeg = (fromEnv && firstExisting([fromEnv])) || bundledFfmpeg() || (commandExists('ffmpeg') ? 'ffmpeg' : null)
    if (!resolvedFfmpeg) console.warn('[ffmpeg] 未找到 ffmpeg，实时转码不可用')
    return resolvedFfmpeg
}

export function resolveFfprobe(): string | null {
    if (resolvedFfprobe !== undefined) return resolvedFfprobe
    const fromEnv = process.env.FFPROBE_PATH
    resolvedFfprobe = (fromEnv && firstExisting([fromEnv])) || bundledFfprobe() || (commandExists('ffprobe') ? 'ffprobe' : null)
    return resolvedFfprobe
}

/** 转码是否可用（有 ffmpeg 即可，ffprobe 只影响时长与编码判断） */
export const transcodeAvailable = (): boolean => Boolean(resolveFfmpeg())

/**
 * 读取视频基本信息。
 * 探测失败时返回全零对象而不是抛错：没有 ffprobe 时仍能靠扩展名判断能否直连播放。
 */
/** 探测失败时的占位值：没有 ffprobe 时仍能靠扩展名判断能否直连播放 */
const EMPTY_PROBE: VideoProbe = { duration: 0, width: 0, height: 0, videoCodec: '', audioCodec: '', hasAudio: false, bitrate: 0, tracks: [], audioTrackCount: 0 }

const probeArgs = (filePath: string): string[] => ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath]

/** 把 ffprobe 的 JSON 输出解析成 VideoProbe（同步 / 异步入口共用） */
function parseProbeOutput(stdout: string): VideoProbe {
    const data = JSON.parse(stdout) as {
        format?: { duration?: string; bit_rate?: string }
        streams?: {
            index?: number
            codec_type?: string
            codec_name?: string
            width?: number
            height?: number
            channels?: number
            tags?: { language?: string; title?: string }
            disposition?: { default?: number }
        }[]
    }
    const streams = data.streams || []
    const video = streams.find((stream) => stream.codec_type === 'video')
    const audio = streams.find((stream) => stream.codec_type === 'audio')

    // 同类轨道按出现顺序编号，与 ffmpeg 的 a:0 / a:1 对齐
    const ordinals = { video: 0, audio: 0, subtitle: 0 }
    const tracks: TrackInfo[] = []
    for (const stream of streams) {
        const type = stream.codec_type
        if (type !== 'video' && type !== 'audio' && type !== 'subtitle') continue
        const codec = stream.codec_name || ''
        const ordinal = ordinals[type]++
        tracks.push({
            index: Number(stream.index) || 0,
            ordinal,
            type,
            codec,
            language: stream.tags?.language || '',
            title: stream.tags?.title || '',
            channels: Number(stream.channels) || 0,
            bitmap: type === 'subtitle' && /pgs|dvd_subtitle|dvb_subtitle|xsub/.test(codec),
            default: Boolean(stream.disposition?.default)
        })
    }

    return {
        duration: Number(data.format?.duration) || 0,
        width: video?.width || 0,
        height: video?.height || 0,
        videoCodec: video?.codec_name || '',
        audioCodec: audio?.codec_name || '',
        hasAudio: Boolean(audio),
        bitrate: Number(data.format?.bit_rate) || 0,
        tracks,
        audioTrackCount: tracks.filter((track) => track.type === 'audio').length
    }
}

/** 命中的缓存：路径 + 文件签名都一致才算，改了文件就重探 */
function cachedProbe(filePath: string, stamp: string): VideoProbe | null {
    const cached = probeCache.get(filePath)
    return cached && cached.stamp === stamp ? cached.probe : null
}

/**
 * 同步探测（会阻塞事件循环，只在确实需要同步结果的旧调用里用）。
 * 新代码一律用 probeVideoAsync —— 一次 ffprobe 就是 100~500ms 的停摆。
 */
export function probeVideo(filePath: string): VideoProbe {
    const ffprobe = resolveFfprobe()
    if (!ffprobe) return EMPTY_PROBE
    let stat: ReturnType<typeof fs.statSync>
    try {
        stat = fs.statSync(filePath)
    } catch {
        return EMPTY_PROBE
    }
    const stamp = `${stat.mtimeMs}-${stat.size}`
    const hit = cachedProbe(filePath, stamp)
    if (hit) return hit

    // spawnSync 不因退出码抛错，能拿到原始 stderr；stdin 设为 ignore，避免服务端 stdin 不可读时 ffprobe 卡住
    const result = spawnSync(ffprobe, probeArgs(filePath), {
        timeout: 30000,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
    })
    if (result.error || result.status !== 0 || !result.stdout) {
        const stderr = result.stderr ? result.stderr.toString('utf8').slice(0, 300) : ''
        console.warn(`[ffprobe] 探测失败 ${path.basename(filePath)}：status=${result.status ?? 'null'} signal=${result.signal ?? ''} ${stderr || result.error?.message || ''}`)
        return EMPTY_PROBE
    }
    const probe = parseProbeOutput(result.stdout.toString())
    probeCache.set(filePath, { stamp, probe })
    return probe
}

/**
 * 异步探测：用 execFile 起子进程并 await，探测期间事件循环照常转。
 * 播放起播、批量探测都走这里 —— 以前用 spawnSync，单个网络盘文件能卡住整台服务 500ms。
 */
export async function probeVideoAsync(filePath: string): Promise<VideoProbe> {
    const ffprobe = resolveFfprobe()
    if (!ffprobe) return EMPTY_PROBE
    let stat: Awaited<ReturnType<typeof fs.promises.stat>>
    try {
        stat = await fs.promises.stat(filePath)
    } catch {
        return EMPTY_PROBE
    }
    const stamp = `${stat.mtimeMs}-${stat.size}`
    const hit = cachedProbe(filePath, stamp)
    if (hit) return hit

    try {
        const { stdout } = await execFileAsync(ffprobe, probeArgs(filePath), {
            timeout: 30000,
            maxBuffer: 8 * 1024 * 1024,
            windowsHide: true
        })
        if (!stdout) return EMPTY_PROBE
        const probe = parseProbeOutput(stdout)
        probeCache.set(filePath, { stamp, probe })
        return probe
    } catch (err) {
        console.warn(`[ffprobe] 探测失败 ${path.basename(filePath)}：${err instanceof Error ? err.message : String(err)}`)
        return EMPTY_PROBE
    }
}

/** 浏览器能直接播放的容器 */
const DIRECT_CONTAINERS = new Set(['.mp4', '.m4v', '.webm', '.mov'])
/** 浏览器原生支持的视频编码 */
const DIRECT_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1'])
/** 浏览器原生支持的音频编码（空串 = 无音轨） */
const DIRECT_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', ''])

/**
 * 判断能否「原画直连」播放。
 * 容器不在白名单（mkv / avi / rmvb…）或编码不认识时一律建议转码，
 * mkv 里塞 h264 虽然偶发能播，但浏览器表现不稳定，不冒这个险。
 */
export function isDirectPlayable(filePath: string, probe: VideoProbe): boolean {
    const ext = path.extname(filePath).toLowerCase()
    if (!DIRECT_CONTAINERS.has(ext)) return false
    // 没有探测结果（缺 ffprobe）时只看容器，避免全部被误判为不可播
    if (!probe.videoCodec) return true
    if (!DIRECT_VIDEO_CODECS.has(probe.videoCodec)) return false
    return DIRECT_AUDIO_CODECS.has(probe.audioCodec)
}

/* ---------- 播放方式规划 ---------- */

/** 取指定序号的音频轨；序号越界时退回第一条 */
export function resolveAudioTrack(probe: VideoProbe, ordinal = 0): TrackInfo | null {
    const tracks = (probe.tracks || []).filter((track) => track.type === 'audio')
    if (!tracks.length) return null
    return tracks.find((track) => track.ordinal === ordinal) || tracks[0]
}

/**
 * 规划播放方式：
 * - direct：容器 + 视频 + 选中的音轨都能被浏览器直接解码
 * - remux：视频能解码，只是容器或音轨不被支持 → 视频 copy、音频转 AAC，省掉整段编码
 * - transcode：视频也要重新编码（hevc / avi / rmvb 等）
 */
export function planPlayback(filePath: string, probe: VideoProbe, audioOrdinal = 0, forceTranscode = false): PlaybackPlan {
    const ext = path.extname(filePath).toLowerCase()
    const containerDirect = DIRECT_CONTAINERS.has(ext)
    const videoOk = !probe.videoCodec || DIRECT_VIDEO_CODECS.has(probe.videoCodec)
    const audio = resolveAudioTrack(probe, audioOrdinal)
    const audioOk = !audio || DIRECT_AUDIO_CODECS.has(audio.codec)
    /*
     * 音频只在是 AAC 时才 copy：MSE 的 SourceBuffer 要按 codecs 串匹配，
     * mp3 / ac3 拷进 fMP4 需要额外拼 mp4a 的 objectType，容易导致整条流被拒。
     * 音频重编码几乎不耗 CPU，换来的是所有容器都能稳定播放。
     */
    const audioCopy = Boolean(audio) && audio.codec === 'aac'

    if (forceTranscode || !videoOk) return { mode: 'transcode', videoCopy: false, audioCopy: false }
    if (containerDirect && audioOk) return { mode: 'direct', videoCopy: true, audioCopy: true }
    return { mode: 'remux', videoCopy: true, audioCopy }
}

/**
 * remux 参数：视频直接 copy，只有音频必要时转 AAC。
 * 关键帧对齐由 -ss 放输入前保证，输出仍是 fragmented MP4 供 MSE 消费。
 */
export function buildRemuxArgs(input: string, startSeconds: number, hasAudio: boolean, audioOrdinal: number, audioCopy: boolean, quality: TranscodeQuality = 'medium'): string[] {
    const profile = TRANSCODE_PROFILES[quality] || TRANSCODE_PROFILES.medium
    const args = ['-hide_banner', '-loglevel', 'error']
    if (startSeconds > 0) args.push('-ss', String(Math.max(0, Math.floor(startSeconds))))
    args.push('-i', input, '-map', '0:v:0')
    if (hasAudio) args.push('-map', `0:a:${audioOrdinal}`)
    args.push('-c:v', 'copy')
    if (hasAudio) {
        if (audioCopy) args.push('-c:a', 'copy')
        else args.push('-c:a', 'aac', '-b:a', profile.audioBitrate, '-ac', '2', '-ar', '48000')
    } else {
        args.push('-an')
    }
    args.push('-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1')
    return args
}

/* ---------- 视频编码器（CPU / 硬件加速） ---------- */

/** 可选的视频编码器：cpu 恒定可用，其余按平台与硬件探测 */
export type EncoderId = 'cpu' | 'nvenc' | 'qsv' | 'amf' | 'vaapi' | 'videotoolbox'

export interface EncoderInfo {
    id: EncoderId
    /** 界面展示名 */
    label: string
    /** 播放器胶囊用的短名，例如 NVENC / AMF */
    short: string
    /** ffmpeg 里的编码器名，例如 h264_nvenc */
    name: string
    /** 是否真的能用（会跑一次试编码） */
    available: boolean
    /** 不可用原因 */
    reason?: string
    /** 是否硬件编码 */
    hardware: boolean
}

const ENCODER_DEFS: Record<EncoderId, { label: string; short: string; name: string; hardware: boolean }> = {
    cpu: { label: 'CPU（x264）', short: 'CPU', name: 'libx264', hardware: false },
    nvenc: { label: 'NVIDIA NVENC', short: 'NVENC', name: 'h264_nvenc', hardware: true },
    qsv: { label: 'Intel Quick Sync', short: 'QSV', name: 'h264_qsv', hardware: true },
    amf: { label: 'AMD AMF', short: 'AMF', name: 'h264_amf', hardware: true },
    vaapi: { label: 'VAAPI', short: 'VAAPI', name: 'h264_vaapi', hardware: true },
    videotoolbox: { label: 'VideoToolbox', short: 'VT', name: 'h264_videotoolbox', hardware: true }
}

/** Linux 下 VAAPI 的默认渲染节点，可用 VAAPI_DEVICE 覆盖 */
const VAAPI_DEVICE = process.env.VAAPI_DEVICE || '/dev/dri/renderD128'
/** QSV 同样指定 Intel 渲染节点：默认跟随 VAAPI_DEVICE，可用 QSV_DEVICE 单独覆盖 */
const QSV_DEVICE = process.env.QSV_DEVICE || VAAPI_DEVICE
/** Linux 下 QSV 走 VDENC 低功耗编码（UHD 770 等 Gen12+ 核显只暴露 EncSliceLP，不带 -low_power 1 会被 Query 拒绝） */
const QSV_LOW_POWER = process.platform === 'linux'

/**
 * QSV 1080p 基准码率。
 * VDENC 低功耗路径不支持 ICQ（-global_quality 会被 Query 拒绝），改用码率型 VBR/CBR；
 * 数值参照 Jellyfin 对 1080p 的档位，再按输出高度线性缩放。
 */
const QSV_BASE_BITRATE: Record<TranscodeQuality, number> = {
    high: 10_000_000,
    medium: 5_000_000,
    low: 2_500_000
}

function qsvBitrate(quality: TranscodeQuality, sourceHeight: number, maxHeight: number): number {
    const base = QSV_BASE_BITRATE[quality] || QSV_BASE_BITRATE.medium
    const outputHeight = maxHeight > 0 ? Math.min(maxHeight, sourceHeight || maxHeight) : sourceHeight || 1080
    const scaled = Math.round((base * outputHeight) / 1080)
    return Math.min(20_000_000, Math.max(800_000, Math.round(scaled / 1000) * 1000))
}

/** 转码读取限速：默认 1.5 倍速，避免服务端一路超前转完整个片把 CPU 吃满 */
const parseReadRate = (value: string | undefined): string => {
    const rate = Number(value)
    if (!Number.isFinite(rate) || rate <= 0) return '1.5'
    return String(Math.min(4, Math.max(0.5, rate)))
}
const TRANSCODE_READ_RATE = parseReadRate(process.env.TRANSCODE_READRATE)

/** 硬件解码支持的输入编码（Linux 下的 QSV / VAAPI；其他平台暂不启用硬解） */
const HW_DECODE_CODECS: Partial<Record<EncoderId, Set<string>>> = {
    qsv: new Set(['h264', 'hevc', 'vp8', 'vp9', 'av1', 'mpeg2video', 'vc1', 'mjpeg']),
    vaapi: new Set(['h264', 'hevc', 'vp8', 'vp9', 'av1', 'mpeg2video', 'vc1', 'wmv3', 'mjpeg'])
}

/** 该编码器能否对当前输入编码启用硬件解码；不支持的输入走软件解码，避免启动失败 */
export function canHardwareDecode(encoder: EncoderId, videoCodec: string): boolean {
    if (process.platform !== 'linux') return false
    const support = HW_DECODE_CODECS[encoder]
    if (!support) return false
    return support.has(String(videoCodec || '').toLowerCase())
}

/** 按平台给出候选顺序：硬件优先，CPU 兜底 */
function encoderCandidates(): EncoderId[] {
    if (process.platform === 'darwin') return ['videotoolbox', 'cpu']
    if (process.platform === 'win32') return ['nvenc', 'qsv', 'amf', 'cpu']
    return ['nvenc', 'qsv', 'vaapi', 'cpu']
}

/** 探测结果缓存：试编码要花几秒，进程内只做一次 */
let encoderCache: EncoderInfo[] | null = null
/** 光看 -encoders 列表还不够，只能说明编译进去了 */
let compiledEncoders: Set<string> | null = null

function listCompiledEncoders(ffmpeg: string): Set<string> {
    if (compiledEncoders) return compiledEncoders
    const names = new Set<string>()
    try {
        const output = execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { timeout: 20000, windowsHide: true }).toString()
        for (const match of output.matchAll(/^\s*[VAS][A-Z.]{5}\s+(\S+)/gm)) names.add(match[1])
    } catch {
        // 拿不到就当作空集，后面会全部按不可用处理
    }
    compiledEncoders = names
    return names
}

/**
 * 试编码：真跑一帧测试图，能过才算可用。
 * QSV 必须显式给 nv12 + 码率，否则 MFXVideoENCODE_Query 会拒绝默认参数
 * （日志是一串「xxx is unsupported」，容易被误判成驱动不可用）。
 */
function probeEncoder(ffmpeg: string, id: EncoderId): { ok: boolean; reason?: string } {
    const input = ['-f', 'lavfi', '-i', 'testsrc=size=640x480:rate=25', '-t', '1']
    let args: string[]
    if (id === 'vaapi') {
        args = ['-hide_banner', '-loglevel', 'error', ...input, '-vaapi_device', VAAPI_DEVICE, '-vf', 'format=nv12,hwupload', '-c:v', ENCODER_DEFS[id].name, '-f', 'null', '-']
    } else if (id === 'qsv') {
        args = [
            '-hide_banner',
            '-loglevel',
            'error',
            ...(process.platform === 'linux' ? ['-qsv_device', QSV_DEVICE] : []),
            ...input,
            '-pix_fmt',
            'nv12',
            '-c:v',
            ENCODER_DEFS[id].name,
            ...(QSV_LOW_POWER ? ['-low_power', '1'] : []),
            '-preset',
            'veryfast',
            '-b:v',
            '2M',
            '-maxrate',
            '2M',
            '-bufsize',
            '4M',
            '-g',
            '48',
            '-f',
            'null',
            '-'
        ]
    } else {
        args = ['-hide_banner', '-loglevel', 'error', ...input, '-pix_fmt', 'yuv420p', '-c:v', ENCODER_DEFS[id].name, '-f', 'null', '-']
    }
    try {
        execFileSync(ffmpeg, args, { timeout: 20000, stdio: 'ignore', windowsHide: true })
        return { ok: true }
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        if (/timeout|ETIMEDOUT/i.test(message)) return { ok: false, reason: '试编码超时' }
        return { ok: false, reason: '本机没有对应的硬件或驱动' }
    }
}

/**
 * 探测可用编码器。
 * 先看 ffmpeg 是否编译进了该编码器，再跑一次试编码，避免「列表里有、实际用不了」。
 */
export function detectEncoders(force = false): EncoderInfo[] {
    if (encoderCache && !force) return encoderCache
    const ffmpeg = resolveFfmpeg()
    const list: EncoderInfo[] = []
    if (!ffmpeg) {
        encoderCache = [{ ...ENCODER_DEFS.cpu, id: 'cpu', available: false, reason: '未找到 ffmpeg' }]
        return encoderCache
    }
    const compiled = listCompiledEncoders(ffmpeg)
    for (const id of encoderCandidates()) {
        const def = ENCODER_DEFS[id]
        if (id === 'cpu') {
            list.push({ id, ...def, available: compiled.has(def.name) || compiled.size === 0 })
            continue
        }
        if (!compiled.has(def.name)) {
            list.push({ id, ...def, available: false, reason: '当前 ffmpeg 未编译该编码器' })
            continue
        }
        const result = probeEncoder(ffmpeg, id)
        list.push({ id, ...def, available: result.ok, reason: result.ok ? undefined : result.reason })
    }
    encoderCache = list
    return list
}

/** 清空探测缓存，供设置页「重新检测」 */
export function resetEncoderCache(): void {
    encoderCache = null
    compiledEncoders = null
}

/**
 * 按偏好挑一个编码器。
 * auto 取第一个可用的硬件编码器，全不可用就回 CPU；
 * 显式指定但不可用时同样回 CPU，保证播放不中断。
 */
export function resolveEncoder(preference: string | undefined): EncoderInfo {
    const all = detectEncoders()
    const cpu = all.find((item) => item.id === 'cpu') as EncoderInfo
    const wanted = preference || 'auto'
    if (wanted !== 'auto') {
        const match = all.find((item) => item.id === wanted)
        if (match?.available) return match
        return cpu
    }
    return all.find((item) => item.hardware && item.available) || cpu
}

/**
 * 组装 ffmpeg 参数：输出 fragmented MP4，边转边发。
 * `-ss` 放在 `-i` 之前做快速定位，拖进度条时能立刻起流。
 * 不同编码器的画质参数不一样（crf / cq / global_quality / qp），按需映射。
 */
export function buildTranscodeArgs(
    input: string,
    startSeconds: number,
    quality: TranscodeQuality,
    hasAudio: boolean,
    encoder: EncoderId = 'cpu',
    audioOrdinal = 0,
    audioCopy = false,
    /** 最大高度：0 = 保持原分辨率 */
    maxHeight = 0,
    /** 源高度：QSV 按输出高度估算目标码率，不传按 1080p 处理 */
    sourceHeight = 0,
    /** 是否启用硬件解码（降 CPU；解码失败时调用方会退回软件解） */
    hwDecode = false,
    /** 源宽度：全 GPU 路径需要预先算好目标分辨率 */
    sourceWidth = 0,
    /** 全 GPU 路径：硬解 → GPU 缩放 → 硬编，帧不下载回 CPU */
    gpuScale = false
): string[] {
    const profile = TRANSCODE_PROFILES[quality] || TRANSCODE_PROFILES.medium
    const args = ['-hide_banner', '-loglevel', 'error']
    const fullGpu = gpuScale && hwDecode && (encoder === 'qsv' || encoder === 'vaapi') && process.platform === 'linux'
    // VAAPI / QSV 都需要声明渲染节点，且必须放在输入之前
    if (encoder === 'vaapi') args.push('-vaapi_device', VAAPI_DEVICE)
    if (encoder === 'qsv' && process.platform === 'linux') args.push('-qsv_device', QSV_DEVICE)
    if (hwDecode && (encoder === 'qsv' || encoder === 'vaapi') && process.platform === 'linux') {
        args.push('-hwaccel', encoder)
        if (encoder === 'vaapi') args.push('-hwaccel_device', VAAPI_DEVICE)
        if (fullGpu) args.push('-hwaccel_output_format', encoder === 'qsv' ? 'qsv' : 'vaapi')
    }
    if (startSeconds > 0) args.push('-ss', String(Math.max(0, Math.floor(startSeconds))))
    // 限制读取速度，防止服务端把整部片一次性转完导致 CPU 长时间高位（可用 TRANSCODE_READRATE 覆盖）
    args.push('-readrate', TRANSCODE_READ_RATE)
    args.push('-i', input, '-map', '0:v:0')
    if (hasAudio) args.push('-map', `0:a:${Math.max(0, audioOrdinal)}`)

    /*
     * 缩放：高度不超过设定上限、宽度按比例取偶数；0 表示原画，不缩放。
     * 全 GPU 路径直接走 scale_qsv / scale_vaapi，不再把帧传回 CPU；
     * VAAPI 软解时需要 format + hwupload，滤镜链顺序不能颠倒。
     */
    const scale = maxHeight > 0 ? `scale=-2:min(${maxHeight}\\,ih)` : ''
    const gpuScaleFilter = (): string => {
        const name = encoder === 'qsv' ? 'scale_qsv' : 'scale_vaapi'
        if (maxHeight > 0 && sourceWidth > 0 && sourceHeight > 0) {
            const outHeight = Math.max(2, Math.min(maxHeight, sourceHeight))
            const outWidth = Math.max(2, Math.round((sourceWidth * outHeight) / sourceHeight / 2) * 2)
            return `${name}=w=${outWidth}:h=${outHeight}:format=nv12`
        }
        return `${name}=format=nv12`
    }
    const filters = fullGpu
        ? gpuScaleFilter()
        : [scale, encoder === 'vaapi' ? 'format=nv12,hwupload' : ''].filter(Boolean).join(',')
    if (filters) args.push('-vf', filters)

    /*
     * 各家量化和 x264 的 crf 不是一个刻度：
     * 实测同一素材、同档位下 AMF 的 qp 需要 +3 才能把码率压到和 x264 crf 相当，
     * NVENC / QSV 同理有轻微偏差，这里统一做一点偏移，避免硬件档位一开码率翻倍。
     */
    const cq = profile.crf
    switch (encoder) {
        case 'nvenc':
            args.push('-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'hq', '-rc', 'vbr', '-cq', String(cq + 2), '-b:v', '0', '-profile:v', 'main')
            args.push('-g', '48', '-forced-idr', '1')
            break
        case 'qsv': {
            const bitrate = qsvBitrate(quality, sourceHeight, maxHeight)
            args.push(
                '-c:v',
                'h264_qsv',
                ...(QSV_LOW_POWER ? ['-low_power', '1'] : []),
                '-preset',
                'veryfast',
                '-b:v',
                String(bitrate),
                '-maxrate',
                String(bitrate),
                '-bufsize',
                String(bitrate * 2),
                '-g',
                '48'
            )
            break
        }
        case 'amf':
            // AMF 用 CQP：I 帧 +3、P 帧 +5，码率与 x264 crf 基本对齐（实测 1.67 vs 1.57 Mbps）
            args.push('-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', String(cq + 3), '-qp_p', String(cq + 5), '-profile:v', 'main')
            args.push('-g', '48')
            break
        case 'vaapi':
            args.push('-c:v', 'h264_vaapi', '-qp', String(cq + 2), '-g', '48')
            break
        case 'videotoolbox': {
            // VideoToolbox 用 0~100 的质量刻度，和 crf 反向
            const vtQuality = quality === 'high' ? 65 : quality === 'low' ? 45 : 55
            args.push('-c:v', 'h264_videotoolbox', '-q:v', String(vtQuality), '-profile:v', 'main', '-g', '48')
            break
        }
        default:
            args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(profile.crf), '-profile:v', 'main')
            // 每 2 秒一个关键帧，保证拖进度条时能快速对齐
            args.push('-g', '48', '-keyint_min', '48', '-sc_threshold', '0')
            break
    }

    // 硬件编码器自己处理像素格式；QSV 固定 nv12（yuv420p 会被 Query 拒绝），VAAPI 走 hwupload，软件编码统一 8bit 4:2:0。
    // 全 GPU 路径输入已是 qsv/vaapi 硬件帧，不能强制软件 pix_fmt，否则会被下载回 CPU。
    if (!fullGpu) {
        if (encoder === 'qsv') args.push('-pix_fmt', 'nv12')
        else if (encoder !== 'vaapi') args.push('-pix_fmt', 'yuv420p')
    }

    if (hasAudio) {
        if (audioCopy) args.push('-c:a', 'copy')
        else args.push('-c:a', 'aac', '-b:a', profile.audioBitrate, '-ac', '2', '-ar', '48000')
    } else args.push('-an')

    args.push('-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1')
    return args
}
