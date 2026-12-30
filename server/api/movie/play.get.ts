/**
 * 播放信息接口：返回分集、时长、播放方式、音轨与字幕列表。
 *
 * 编码信息优先读 item_files（扫描后就探好了），只有缺记录时才现场 ffprobe。
 * 这样打开一部片几乎不产生探测开销，探测失败的文件也不会每次播放都卡在超时上。
 */
import { findMovieByRef } from '../../libs/findMovie.ts'
import { resolveVideoParts } from '../../libs/videoFile.ts'
import { globalState } from '../../libs/globalState.ts'
import { planPlayback, probeVideoAsync, resolveEncoder, transcodeAvailable, type VideoProbe } from '../../libs/ffmpeg.ts'
import { listSubtitleTracks } from '../../libs/subtitles.ts'
import { loadItemFiles, type MediaFile } from '../../db/itemFiles.ts'

/** 把子表里的一行还原成 VideoProbe：字幕列表与音轨菜单都依赖 tracks */
const storedProbe = (file: MediaFile): VideoProbe => ({
    duration: file.duration,
    width: file.width,
    height: file.height,
    videoCodec: file.videoCodec,
    audioCodec: file.audioCodec,
    hasAudio: file.hasAudio,
    bitrate: file.bitrate,
    tracks: [...file.audioTracks, ...file.subtitleTracks],
    audioTrackCount: file.audioTracks.length
})

export default defineEventHandler(async (event) => {
    try {
        const { key } = getQuery(event)
        if (typeof key !== 'string' || !key) return useErrorRes('缺少影片标识')
        const movieInfo = findMovieByRef(key)
        if (!movieInfo) return useErrorRes('影片不存在')

        const resolved = resolveVideoParts(movieInfo)
        if (!resolved.length) return useErrorRes('找不到可播放的视频文件')
        const ffmpegReady = transcodeAvailable()

        // 子表按分集存；路径对不上（整理后改名）时退回现场探测
        const stored = new Map(loadItemFiles(movieInfo.id).map((file) => [file.path, file]))

        // 分集并发探测：每部一个子进程，await 期间事件循环照常处理别的请求
        const parts = await Promise.all(
            resolved.map(async (part) => {
            const row = stored.get(part.filePath)
            const probed: VideoProbe = row ? storedProbe(row) : await probeVideoAsync(part.filePath)
            const plan = planPlayback(part.filePath, probed)
            // 没有 ffmpeg 时 remux 也做不了，只能退回直连 / 失败提示
            const mode = plan.mode === 'remux' && !ffmpegReady ? 'transcode' : plan.mode
            const audioTracks = (probed.tracks || [])
                .filter((track) => track.type === 'audio')
                .map((track) => ({
                    ordinal: track.ordinal,
                    codec: track.codec,
                    language: track.language,
                    title: track.title,
                    channels: track.channels,
                    default: track.default
                }))
            // 老探测结果没有轨道信息但明确有音轨时，至少给一条默认轨
            if (!audioTracks.length && probed.hasAudio) audioTracks.push({ ordinal: 0, codec: probed.audioCodec, language: '', title: '', channels: 0, default: true })

            return {
                index: part.index,
                label: part.label,
                size: part.size,
                duration: Math.round(probed.duration),
                width: probed.width,
                height: probed.height,
                /** 文件码率：直连播放时信息面板没有实测值，用它兜底 */
                bitrate: probed.bitrate,
                /** 容器扩展名（.mp4 / .mkv）：浏览器能力判定要用它 */
                container: (row?.container || part.filePath.slice(part.filePath.lastIndexOf('.'))).toLowerCase(),
                videoCodec: probed.videoCodec,
                audioCodec: probed.audioCodec,
                /** 编码是否来自子表（false = 现场探测或探测失败） */
                probed: Boolean(row),
                /** 服务端建议：direct 才能直接给 video.src；客户端会用浏览器能力复核 */
                directPlayable: mode === 'direct',
                /** direct = 原画直连；remux = 只重封装；transcode = 完整转码 */
                mode,
                audioTracks,
                subtitleTracks: listSubtitleTracks(part.filePath, probed)
            }
            })
        )

        const playback = globalState.playbackSettings
        const encoder = resolveEncoder(playback.encoder)
        return {
            id: movieInfo.id,
            title: movieInfo.title || movieInfo.fileName || movieInfo.code,
            code: movieInfo.code,
            uncensored: movieInfo.uncensored,
            /** 影片所在目录：媒体库里的影片带完整路径，用于展示 */
            folder: movieInfo.folder,
            /** 首集时长（秒），转码模式下进度条靠它算总长 */
            duration: parts[0].duration,
            parts,
            transcode: {
                available: ffmpegReady,
                /** 系统是否开启「转码播放」；关闭时浏览器解不了的格式直接报错，不偷偷转码 */
                defaultEnabled: playback.transcodeEnabled,
                quality: playback.quality,
                /** 播放器打开时的默认分辨率上限（0 = 原尺寸），用户可在播放器里临时改 */
                maxHeight: playback.maxHeight,
                /** 实际会用到的编码器，播放器胶囊据此显示 AMF / NVENC */
                encoder: { id: encoder.id, short: encoder.short, label: encoder.label, hardware: encoder.hardware }
            }
        }
    } catch {
        return useErrorRes('读取播放信息失败')
    }
})
