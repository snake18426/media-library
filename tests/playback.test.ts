/** 播放方式规划（remux / 转码）、音轨选择与字幕转换。 */
import { describe, expect, it } from 'bun:test'
import { buildRemuxArgs, buildTranscodeArgs, planPlayback, type VideoProbe } from '../server/libs/ffmpeg.ts'
import { srtToVtt } from '../server/libs/subtitles.ts'

const probe = (over: Partial<VideoProbe> = {}): VideoProbe => ({
    duration: 120,
    width: 1920,
    height: 1080,
    videoCodec: 'h264',
    audioCodec: 'aac',
    hasAudio: true,
    bitrate: 5_000_000,
    tracks: [
        { index: 0, ordinal: 0, type: 'video', codec: 'h264', language: '', title: '', channels: 0, bitmap: false, default: true },
        { index: 1, ordinal: 0, type: 'audio', codec: 'aac', language: 'jpn', title: '日语', channels: 2, bitmap: false, default: true }
    ],
    audioTrackCount: 1,
    ...over
})

const dualAudio = (): VideoProbe =>
    probe({
        audioCodec: 'aac',
        tracks: [
            { index: 0, ordinal: 0, type: 'video', codec: 'h264', language: '', title: '', channels: 0, bitmap: false, default: true },
            { index: 1, ordinal: 0, type: 'audio', codec: 'aac', language: 'jpn', title: '日语', channels: 2, bitmap: false, default: true },
            { index: 2, ordinal: 1, type: 'audio', codec: 'ac3', language: 'eng', title: '英语 5.1', channels: 6, bitmap: false, default: false }
        ],
        audioTrackCount: 2
    })

describe('planPlayback', () => {
    it('mp4 + h264 + aac 直接播放', () => {
        expect(planPlayback('a.mp4', probe()).mode).toBe('direct')
    })

    it('mkv 里是 h264 时只重封装，不重新编码', () => {
        const plan = planPlayback('a.mkv', probe())
        expect(plan.mode).toBe('remux')
        expect(plan.videoCopy).toBe(true)
        expect(plan.audioCopy).toBe(true)
    })

    it('容器能直连但音轨是 ac3 时，视频 copy、音频转 AAC', () => {
        const ac3 = probe({
            audioCodec: 'ac3',
            tracks: [
                { index: 0, ordinal: 0, type: 'video', codec: 'h264', language: '', title: '', channels: 0, bitmap: false, default: true },
                { index: 1, ordinal: 0, type: 'audio', codec: 'ac3', language: 'jpn', title: '日语', channels: 6, bitmap: false, default: true }
            ]
        })
        const plan = planPlayback('a.mp4', ac3)
        expect(plan.mode).toBe('remux')
        expect(plan.videoCopy).toBe(true)
        expect(plan.audioCopy).toBe(false)
    })

    it('第二条音轨是 ac3 时同样只转音频', () => {
        const plan = planPlayback('a.mkv', dualAudio(), 1)
        expect(plan.mode).toBe('remux')
        expect(plan.audioCopy).toBe(false)
    })

    it('hevc / avi 视频需要完整转码', () => {
        expect(planPlayback('a.mkv', probe({ videoCodec: 'hevc' })).mode).toBe('transcode')
        expect(planPlayback('a.avi', probe({ videoCodec: 'mpeg4' })).mode).toBe('transcode')
    })

    it('强制转码时即使能 remux 也走完整转码', () => {
        expect(planPlayback('a.mkv', probe(), 0, true).mode).toBe('transcode')
    })
})

describe('buildRemuxArgs', () => {
    it('视频 copy、音频 copy，并输出到管道', () => {
        const args = buildRemuxArgs('D:/a.mkv', 0, true, 0, true)
        expect(args[args.indexOf('-c:v') + 1]).toBe('copy')
        expect(args[args.indexOf('-c:a') + 1]).toBe('copy')
        expect(args.includes('libx264')).toBe(false)
        expect(args[args.length - 1]).toBe('pipe:1')
        expect(args[args.indexOf('-map') + 1]).toBe('0:v:0')
    })

    it('指定音轨与起点：-ss 在 -i 之前，map 用 a:1', () => {
        const args = buildRemuxArgs('D:/a.mkv', 300, true, 1, false)
        expect(args.indexOf('-ss')).toBeLessThan(args.indexOf('-i'))
        expect(args).toContain('0:a:1')
        expect(args[args.indexOf('-c:a') + 1]).toBe('aac')
    })

    it('无音轨时 -an', () => {
        const args = buildRemuxArgs('D:/a.mkv', 0, false, 0, true)
        expect(args).toContain('-an')
        expect(args.includes('-c:a')).toBe(false)
    })
})

describe('buildTranscodeArgs 音轨映射', () => {
    it('默认映射 a:0，指定序号后映射 a:1', () => {
        expect(buildTranscodeArgs('a.mkv', 0, 'medium', true).join(' ')).toContain('0:a:0')
        expect(buildTranscodeArgs('a.mkv', 0, 'medium', true, 'cpu', 1).join(' ')).toContain('0:a:1')
    })
})

describe('srtToVtt', () => {
    it('补 WEBVTT 头并把时间戳逗号换成点', () => {
        const vtt = srtToVtt('1\n00:00:01,500 --> 00:00:03,000\n你好\n')
        expect(vtt.startsWith('WEBVTT')).toBe(true)
        expect(vtt).toContain('00:00:01.500 --> 00:00:03.000')
        expect(vtt).not.toContain(',500')
    })

    it('去掉 BOM 和 CRLF', () => {
        const vtt = srtToVtt('\uFEFF1\r\n00:00:00,000 --> 00:00:01,000\r\n测试\r\n')
        expect(vtt).not.toContain('\r')
        expect(vtt).toContain('00:00:00.000 --> 00:00:01.000')
    })
})
