/**
 * 浏览器能不能直接播这一集。
 *
 * 判断顺序：容器 → 视频编码 → 音频编码，全部按 RFC 6381 拼成 MIME 交给浏览器问一遍。
 * 为什么不用简单的白名单：同一台机器上 Chrome 能解的 hevc、Safari 能解的 mkv 都不一样，
 * 问浏览器本体比维护一份能力表靠谱。拼不出 MIME（编码名不认识）时返回 unknown，
 * 让调用方退回服务端的建议值，播放失败后还能自动转码兜底。
 */

/** 容器 → 浏览器可尝试的 MIME 家族；没有列出的容器一律当作不可直连 */
const CONTAINER_MIME: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.mov': 'video/mp4',
    '.webm': 'video/webm'
}

/** 编码名（ffprobe 的 codec_name）→ RFC 6381 编码串 */
const CODEC_STRING: Record<string, string> = {
    h264: 'avc1.42E01E',
    hevc: 'hvc1.1.6.L93.B0',
    h265: 'hvc1.1.6.L93.B0',
    av1: 'av01.0.05M.08',
    vp8: 'vp8',
    vp9: 'vp09.00.10.08',
    mpeg4: 'mp4v.20.8',
    aac: 'mp4a.40.2',
    mp3: 'mp3',
    opus: 'opus',
    vorbis: 'vorbis',
    flac: 'flac',
    alac: 'alac',
    ac3: 'ac-3',
    eac3: 'ec-3',
    pcm_s16le: 'pcm-s16',
    pcm_s24le: 'pcm-s24'
}

export type PlaybackSupport = 'yes' | 'no' | 'unknown'

export interface MediaSupportInput {
    /** 容器扩展名，带点不区分大小写 */
    container: string
    videoCodec: string
    audioCodec: string
    hasAudio?: boolean
}

/** 浏览器能力探针：测试时可以注入假实现 */
export interface SupportProbe {
    canPlayType: (mime: string) => string
    isTypeSupported?: (mime: string) => boolean
}

const normalizeContainer = (value: string): string => {
    const trimmed = (value || '').trim().toLowerCase()
    if (!trimmed) return ''
    return trimmed.startsWith('.') ? trimmed : `.${trimmed}`
}

const codecOf = (codec: string): string | null => {
    const key = (codec || '').trim().toLowerCase()
    if (!key) return null
    return CODEC_STRING[key] || null
}

/** 运行时探测浏览器能力；SSR 阶段没有 DOM，返回 null 由调用方按 unknown 处理 */
export function detectSupportProbe(): SupportProbe | null {
    if (typeof document === 'undefined') return null
    const video = document.createElement('video')
    if (typeof video.canPlayType !== 'function') return null
    return {
        canPlayType: (mime: string) => video.canPlayType(mime),
        isTypeSupported: typeof MediaSource !== 'undefined' ? (mime: string) => MediaSource.isTypeSupported(mime) : undefined
    }
}

/**
 * 判定能否直连播放。
 * - no：容器不在白名单，或 MIME 被浏览器明确拒绝
 * - yes：浏览器给出 "maybe" / "probably"（空串才是否决）
 * - unknown：缺编码信息，或编码名不在映射表里 —— 交给服务端建议值
 */
export function mediaPlaybackSupport(info: MediaSupportInput, probe: SupportProbe | null = detectSupportProbe()): PlaybackSupport {
    if (!probe) return 'unknown'

    const mime = CONTAINER_MIME[normalizeContainer(info.container)]
    if (!mime) return 'no'

    const video = codecOf(info.videoCodec)
    if (!video) return info.videoCodec ? 'no' : 'unknown'
    // 有音轨但编码不认识（dts 之类）时别指望浏览器，直接判不可播
    const audio = info.hasAudio === false ? null : codecOf(info.audioCodec)
    if (info.hasAudio !== false && info.audioCodec && !audio) return 'no'

    const codecs = audio ? `${video},${audio}` : video
    const withCodecs = `${mime}; codecs="${codecs}"`
    if (probe.canPlayType(withCodecs)) return 'yes'
    if (probe.isTypeSupported?.(withCodecs)) return 'yes'

    // 部分浏览器对带 codecs 的串返回空串，但对容器本身支持；再问一次纯容器
    return probe.canPlayType(mime) ? 'unknown' : 'no'
}

/** 给界面看的编码短名：hevc → HEVC，aac → AAC */
export const codecLabel = (codec: string): string => {
    const key = (codec || '').trim().toLowerCase()
    if (!key) return '未知'
    const alias: Record<string, string> = { h264: 'H.264', hevc: 'HEVC', h265: 'HEVC', mpeg4: 'MPEG-4', av1: 'AV1', vp9: 'VP9', vp8: 'VP8' }
    return alias[key] || key.toUpperCase()
}

/** 实际播放路线：原画 / 只换封装 / 完整转码 / 走不通 */
export type PlaybackRoute = 'direct' | 'remux' | 'transcode' | 'blocked'

export interface RouteInput {
    /** 浏览器能力判定结果 */
    support: PlaybackSupport
    /** 服务端建议（编码没探到时作为兜底依据） */
    serverDirect: boolean
    /** 服务端规划的模式，决定转码时能不能只换封装 */
    serverMode: 'direct' | 'remux' | 'transcode'
    /** 服务端是否有 ffmpeg */
    transcodeAvailable: boolean
    /** 系统设置里是否打开「转码播放」 */
    transcodeEnabled: boolean
}

/**
 * 决定这一集怎么播：
 * 1) 浏览器能解 → 原画直连（最省资源，也是默认路径）；
 * 2) 解不了且转码打开 → 视频能 copy 就只换封装，编码本身不支持才整段重编码；
 * 3) 解不了又没开转码 → blocked，由界面给出「去哪打开」的明确提示。
 */
export function decidePlaybackRoute(input: RouteInput): PlaybackRoute {
    const playable = input.support === 'yes' || (input.support === 'unknown' && input.serverDirect)
    if (playable) return 'direct'
    if (!input.transcodeAvailable || !input.transcodeEnabled) return 'blocked'
    return input.serverMode === 'transcode' ? 'transcode' : 'remux'
}
