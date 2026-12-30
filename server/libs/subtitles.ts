/** 字幕：发现外挂字幕、把内嵌文本字幕转成 WebVTT 给浏览器。 */
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'

import { resolveFfmpeg, type VideoProbe } from './ffmpeg.ts'

/**
 * execFile 的 promise 版：不依赖 promisify 的推断（它在 execFile 的重载上会退化成 0 参数）。
 */
const runFile = (file: string, args: string[], options: { timeout?: number; maxBuffer?: number; windowsHide?: boolean }): Promise<{ stdout: string; stderr: string }> =>
    new Promise((resolve, reject) => {
        execFile(file, args, options, (err, stdout, stderr) => {
            if (err) reject(err)
            else resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
        })
    })

export interface SubtitleTrack {
    /** 请求参数里的 track 值 */
    id: string
    /** 菜单展示名 */
    label: string
    /** BCP47 语言标签，可能为空 */
    language: string
    source: 'external' | 'embedded'
    /** srt / ass / vtt / subrip / ass 等 */
    format: string
    /** 图片字幕无法转 VTT */
    bitmap: boolean
}

/** 支持的外挂字幕扩展名，按优先级排序（vtt 直接可用，排前面） */
const SIDECAR_EXTS = ['.vtt', '.srt', '.ass', '.ssa']

const codecLabel = (codec: string): string => {
    const map: Record<string, string> = { subrip: 'SRT', ass: 'ASS', ssa: 'SSA', webvtt: 'VTT', mov_text: 'MOV', hdmv_pgs_subtitle: 'PGS', dvd_subtitle: 'VobSub' }
    return map[codec] || codec.toUpperCase()
}

/** 发现一条视频轨道可用的字幕：优先外挂同名文件，其次内嵌文本轨 */
export function listSubtitleTracks(videoPath: string, probe: VideoProbe): SubtitleTrack[] {
    const tracks: SubtitleTrack[] = []
    const dir = path.dirname(videoPath)
    const base = path.basename(videoPath, path.extname(videoPath))

    for (const ext of SIDECAR_EXTS) {
        const filePath = path.join(dir, base + ext)
        if (!fs.existsSync(filePath)) continue
        tracks.push({
            id: `external:${ext.slice(1)}`,
            label: `外挂 ${ext.slice(1).toUpperCase()}`,
            language: '',
            source: 'external',
            format: ext.slice(1),
            bitmap: false
        })
    }

    for (const track of (probe.tracks || []).filter((item) => item.type === 'subtitle')) {
        const name = track.title || track.language || `轨道 ${track.ordinal + 1}`
        tracks.push({
            id: `embedded:${track.ordinal}`,
            label: `内嵌 ${name}${track.bitmap ? '（图片，不可用）' : `（${codecLabel(track.codec)}）`}`,
            language: track.language,
            source: 'embedded',
            format: track.codec,
            bitmap: track.bitmap
        })
    }
    return tracks
}

/** srt → WebVTT：补头，把时间戳里的逗号换成点 */
export function srtToVtt(raw: string): string {
    const body = raw
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
    return `WEBVTT\n\n${body}`.trimEnd()
}

/** 用 ffmpeg 把 ass / 内嵌字幕转成 WebVTT 文本（异步：转换期间不占住事件循环，内嵌字幕可能要几十秒） */
async function convertWithFfmpeg(input: string, mapSelector?: string): Promise<string> {
    const ffmpeg = resolveFfmpeg()
    if (!ffmpeg) throw new Error('服务端未安装 ffmpeg，无法转换字幕')
    const args = ['-hide_banner', '-loglevel', 'error', '-i', input]
    if (mapSelector) args.push('-map', mapSelector)
    args.push('-f', 'webvtt', '-')
    const { stdout } = await runFile(ffmpeg, args, { timeout: 60000, maxBuffer: 16 * 1024 * 1024, windowsHide: true })
    return stdout
}

/** 取字幕正文（WebVTT）；不支持的轨道抛错，由接口转成 4xx */
export async function loadSubtitleVtt(videoPath: string, track: SubtitleTrack): Promise<string> {
    if (track.bitmap) throw new Error('图片字幕无法转换为网页字幕')

    if (track.source === 'external') {
        const filePath = path.join(path.dirname(videoPath), `${path.basename(videoPath, path.extname(videoPath))}.${track.format}`)
        if (!fs.existsSync(filePath)) throw new Error('字幕文件不存在')
        if (track.format === 'vtt') return fs.promises.readFile(filePath, 'utf8')
        if (track.format === 'srt') return srtToVtt(await fs.promises.readFile(filePath, 'utf8'))
        return convertWithFfmpeg(filePath)
    }

    const ordinal = Number(track.id.split(':')[1]) || 0
    return convertWithFfmpeg(videoPath, `0:s:${ordinal}`)
}
