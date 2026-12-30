/**
 * 播放器共享类型与静态配置。
 * 从 VideoPlayer.vue 抽出：纯类型、选项档位与调参常量，不依赖组件状态。
 */

/** 倍速可选档位：覆盖慢速精看到快速浏览的常见需求 */
export const RATE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const

/** 转码输出分辨率：0 = 跟源一样大 */
export const HEIGHT_OPTIONS = [
    { value: 0, label: '原尺寸' },
    { value: 1080, label: '1080p' },
    { value: 720, label: '720p' },
    { value: 480, label: '480p' }
] as const

/** 质量档：与后端 TRANSCODE_PROFILES 的 CRF 对齐，改这里要同步 server/libs/ffmpeg.ts */
export const QUALITY_OPTIONS = [
    { value: 'high', label: '高', hint: 'CRF 20' },
    { value: 'medium', label: '中', hint: 'CRF 23' },
    { value: 'low', label: '低', hint: 'CRF 27' }
] as const

/** 控制条自动隐藏的等待时间 */
export const IDLE_DELAY = 2600
/** 续播阈值：太靠前（片头）或太靠后（片尾）就没必要续播 */
export const RESUME_MIN = 8
export const RESUME_TAIL = 8
/** MSE 追加队列上限：堆太多会吃内存，超过就暂停读取等 SourceBuffer 消化 */
export const MSE_QUEUE_LIMIT = 24

export type PlaybackRoute = 'direct' | 'remux' | 'transcode' | 'blocked'
export type TranscodeQuality = 'high' | 'medium' | 'low'

export interface PlayAudioTrack {
    ordinal: number
    codec: string
    language: string
    title: string
    channels: number
    default: boolean
}

export interface PlaySubtitleTrack {
    id: string
    label: string
    language: string
    source: 'external' | 'embedded'
    format: string
    bitmap: boolean
}

export interface PlayPart {
    index: number
    label: string
    size: number
    duration: number
    width: number
    height: number
    /** 文件整体码率（bps），直连播放时信息面板用它 */
    bitrate: number
    videoCodec: string
    audioCodec: string
    /** 容器扩展名（.mp4 / .mkv），浏览器能力判定要用 */
    container: string
    /** 编码是否来自扫描时的探测结果 */
    probed?: boolean
    /** 服务端建议：能不能直连。真实判断还要过一遍浏览器能力 */
    directPlayable: boolean
    /** direct = 原画；remux = 只重封装；transcode = 完整转码 */
    mode: 'direct' | 'remux' | 'transcode'
    audioTracks: PlayAudioTrack[]
    subtitleTracks: PlaySubtitleTrack[]
}

export interface PlayMeta {
    duration: number
    parts: PlayPart[]
    transcode: {
        available: boolean
        defaultEnabled: boolean
        quality: 'high' | 'medium' | 'low'
        /** 系统设置里的默认分辨率上限，0 = 原尺寸 */
        maxHeight: number
        /** 实际会用的编码器（AMF / NVENC / CPU…） */
        encoder: { id: string; short: string; label: string; hardware: boolean }
    }
}

export interface StatsSnapshot {
    /** 实时解码帧率 */
    fps: string
    /** 丢帧 / 总帧 */
    dropped: string
    bitrate: string
    buffer: string
    /** 实际解码出来的画幅 */
    output: string
    /** 码率是实测（转码流按收到的字节算）还是文件探测值 */
    measured: boolean
}
