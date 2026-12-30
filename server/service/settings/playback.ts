/** 播放设置：实时转码默认开关、画质档位、最大分辨率与编码器偏好。 */
import { globalState } from '../../libs/globalState.ts'
import { loadPlaybackSettings as read, savePlaybackSettings as write } from '../../config/store.ts'
import { DEFAULT_PLAYBACK_SETTINGS } from '../../config/defaults.ts'

const QUALITIES = new Set(['high', 'medium', 'low'])
/** 允许的转码高度：0 表示保持原分辨率 */
const HEIGHTS = new Set([0, 1080, 720, 480])
/** 可选编码器：与 ffmpeg 侧的 EncoderId 对齐，auto 表示自动挑硬件 */
const ENCODERS = new Set(['auto', 'cpu', 'nvenc', 'qsv', 'amf', 'vaapi', 'videotoolbox'])

/** 归一化：非法画质 / 编码器退回默认值，避免客户端传什么就存什么 */
export function normalizePlaybackSettings(input: Partial<PlaybackSettings> | undefined): PlaybackSettings {
    const quality = input?.quality
    const encoder = input?.encoder
    const maxHeight = Number(input?.maxHeight)
    return {
        transcodeEnabled: Boolean(input?.transcodeEnabled ?? DEFAULT_PLAYBACK_SETTINGS.transcodeEnabled),
        quality: quality && QUALITIES.has(quality) ? quality : DEFAULT_PLAYBACK_SETTINGS.quality,
        maxHeight: HEIGHTS.has(maxHeight) ? maxHeight : DEFAULT_PLAYBACK_SETTINGS.maxHeight,
        encoder: encoder && ENCODERS.has(encoder) ? encoder : DEFAULT_PLAYBACK_SETTINGS.encoder
    }
}

/** 从磁盘加载播放设置 */
export function loadPlaybackSettings(): PlaybackSettings {
    globalState.playbackSettings = normalizePlaybackSettings(read() as Partial<PlaybackSettings>)
    return globalState.playbackSettings
}

/** 保存播放设置 */
export function savePlaybackSettings(settings: Partial<PlaybackSettings>): PlaybackSettings {
    const merged = normalizePlaybackSettings({ ...globalState.playbackSettings, ...settings })
    write(merged)
    globalState.playbackSettings = merged
    return merged
}
