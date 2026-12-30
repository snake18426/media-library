/** 字幕发现与转换：外挂同名文件优先，srt 转 VTT，图片字幕不可用。 */
import { describe, expect, it, afterAll } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { listSubtitleTracks, loadSubtitleVtt } from '../server/libs/subtitles.ts'
import type { VideoProbe } from '../server/libs/ffmpeg.ts'

const dir = mkdtempSync(join(tmpdir(), 'vt-sub-'))
const videoPath = join(dir, 'ABC-123.mp4')

const baseProbe = (tracks: VideoProbe['tracks'] = []): VideoProbe => ({
    duration: 60,
    width: 1280,
    height: 720,
    videoCodec: 'h264',
    audioCodec: 'aac',
    hasAudio: true,
    bitrate: 0,
    tracks,
    audioTrackCount: 1
})

afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('listSubtitleTracks', () => {
    it('识别同名外挂 srt / vtt，按 vtt 优先排序', () => {
        writeFileSync(join(dir, 'ABC-123.srt'), '1\n00:00:01,000 --> 00:00:02,000\nhi\n')
        writeFileSync(join(dir, 'ABC-123.vtt'), 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nhi\n')
        const tracks = listSubtitleTracks(videoPath, baseProbe())
        expect(tracks.map((track) => track.id)).toEqual(['external:vtt', 'external:srt'])
        expect(tracks[0].source).toBe('external')
    })

    it('内嵌文本字幕可用，图片字幕标记 bitmap', () => {
        const probe = baseProbe([
            { index: 2, ordinal: 0, type: 'subtitle', codec: 'subrip', language: 'jpn', title: '日文', channels: 0, bitmap: false, default: true },
            { index: 3, ordinal: 1, type: 'subtitle', codec: 'hdmv_pgs_subtitle', language: 'chi', title: '', channels: 0, bitmap: true, default: false }
        ])
        const tracks = listSubtitleTracks(videoPath, probe)
        const embedded = tracks.filter((track) => track.source === 'embedded')
        expect(embedded).toHaveLength(2)
        expect(embedded[0].id).toBe('embedded:0')
        expect(embedded[1].bitmap).toBe(true)
        expect(embedded[1].label).toContain('不可用')
    })
})

describe('loadSubtitleVtt', () => {
    it('外挂 vtt 原样返回', async () => {
        const tracks = listSubtitleTracks(videoPath, baseProbe())
        const vtt = tracks.find((track) => track.id === 'external:vtt')
        expect((await loadSubtitleVtt(videoPath, vtt!)).startsWith('WEBVTT')).toBe(true)
    })

    it('外挂 srt 转成合法 VTT', async () => {
        const tracks = listSubtitleTracks(videoPath, baseProbe())
        const srt = tracks.find((track) => track.id === 'external:srt')
        const vtt = await loadSubtitleVtt(videoPath, srt!)
        expect(vtt.startsWith('WEBVTT')).toBe(true)
        expect(vtt).toContain('00:00:01.000 --> 00:00:02.000')
    })

    it('图片字幕直接拒绝', async () => {
        const bitmap = { id: 'embedded:1', label: 'PGS', language: '', source: 'embedded' as const, format: 'hdmv_pgs_subtitle', bitmap: true }
        await expect(loadSubtitleVtt(videoPath, bitmap)).rejects.toThrow('图片字幕')
    })
})
