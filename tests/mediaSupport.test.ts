/** 浏览器直连能力判定：容器 + 编码 → MIME，交给浏览器问一遍。 */
import { describe, expect, it } from 'bun:test'
import { codecLabel, decidePlaybackRoute, mediaPlaybackSupport, type SupportProbe } from '../app/utils/mediaSupport.ts'

/** 假探针：只认列出来的 MIME，其余返回空串（= 不支持） */
const probeOf = (supported: string[], typeSupported: string[] = []): SupportProbe => ({
    canPlayType: (mime) => (supported.includes(mime) ? 'probably' : ''),
    isTypeSupported: (mime) => typeSupported.includes(mime)
})

describe('mediaPlaybackSupport', () => {
    it('mp4 + h264 + aac 且浏览器认可 → 可以直连', () => {
        const probe = probeOf(['video/mp4; codecs="avc1.42E01E,mp4a.40.2"'])
        expect(mediaPlaybackSupport({ container: '.mp4', videoCodec: 'h264', audioCodec: 'aac', hasAudio: true }, probe)).toBe('yes')
    })

    it('mkv 一律不直连（容器不在白名单）', () => {
        const probe = probeOf(['video/x-matroska; codecs="avc1.42E01E,mp4a.40.2"'])
        expect(mediaPlaybackSupport({ container: '.mkv', videoCodec: 'h264', audioCodec: 'aac', hasAudio: true }, probe)).toBe('no')
    })

    it('mp4 + hevc：浏览器不认 hvc1 时不直连', () => {
        expect(mediaPlaybackSupport({ container: '.mp4', videoCodec: 'hevc', audioCodec: 'aac', hasAudio: true }, probeOf([]))).toBe('no')
    })

    it('MediaSource 认这个 MIME 时也算可以（部分浏览器 canPlayType 保守）', () => {
        const probe = probeOf([], ['video/mp4; codecs="avc1.42E01E,mp4a.40.2"'])
        expect(mediaPlaybackSupport({ container: 'mp4', videoCodec: 'h264', audioCodec: 'aac', hasAudio: true }, probe)).toBe('yes')
    })

    it('无音轨时只用视频编码串', () => {
        const probe = probeOf(['video/mp4; codecs="avc1.42E01E"'])
        expect(mediaPlaybackSupport({ container: '.mp4', videoCodec: 'h264', audioCodec: '', hasAudio: false }, probe)).toBe('yes')
    })

    it('音轨是 dts 之类不认识的编码 → 不直连', () => {
        expect(mediaPlaybackSupport({ container: '.mp4', videoCodec: 'h264', audioCodec: 'dts', hasAudio: true }, probeOf([]))).toBe('no')
    })

    it('编码没探到 → unknown，交给服务端建议值', () => {
        expect(mediaPlaybackSupport({ container: '.mp4', videoCodec: '', audioCodec: '', hasAudio: true }, probeOf([]))).toBe('unknown')
    })

    it('没有 DOM（SSR 阶段）→ unknown', () => {
        expect(mediaPlaybackSupport({ container: '.mp4', videoCodec: 'h264', audioCodec: 'aac', hasAudio: true }, null)).toBe('unknown')
    })

    it('带 codecs 的串被拒但容器本身可以 → unknown（允许先试一次直连）', () => {
        const probe: SupportProbe = { canPlayType: (mime) => (mime === 'video/mp4' ? 'maybe' : '') }
        expect(mediaPlaybackSupport({ container: '.mp4', videoCodec: 'h264', audioCodec: 'aac', hasAudio: true }, probe)).toBe('unknown')
    })
})

describe('codecLabel', () => {
    it('常见编码给人看的短名', () => {
        expect(codecLabel('h264')).toBe('H.264')
        expect(codecLabel('hevc')).toBe('HEVC')
        expect(codecLabel('h265')).toBe('HEVC')
        expect(codecLabel('aac')).toBe('AAC')
        expect(codecLabel('')).toBe('未知')
    })
})


describe('decidePlaybackRoute', () => {
    const base = { serverDirect: false, serverMode: 'transcode' as const, transcodeAvailable: true, transcodeEnabled: true }

    it('浏览器能解就原画直连，与转码开关无关', () => {
        expect(decidePlaybackRoute({ ...base, support: 'yes', serverDirect: true })).toBe('direct')
        expect(decidePlaybackRoute({ ...base, support: 'yes', serverDirect: true, transcodeEnabled: false })).toBe('direct')
    })

    it('编码没探到（unknown）时跟着服务端建议走', () => {
        expect(decidePlaybackRoute({ ...base, support: 'unknown', serverDirect: true })).toBe('direct')
        expect(decidePlaybackRoute({ ...base, support: 'unknown', serverDirect: false })).toBe('transcode')
    })

    it('解不了且转码打开：视频能 copy 时只换封装', () => {
        expect(decidePlaybackRoute({ ...base, support: 'no', serverMode: 'remux' })).toBe('remux')
        expect(decidePlaybackRoute({ ...base, support: 'no', serverMode: 'direct' })).toBe('remux')
    })

    it('解不了且转码打开：视频编码本身不支持才整段转码', () => {
        expect(decidePlaybackRoute({ ...base, support: 'no', serverMode: 'transcode' })).toBe('transcode')
    })

    it('解不了又没开转码 → blocked', () => {
        expect(decidePlaybackRoute({ ...base, support: 'no', transcodeEnabled: false })).toBe('blocked')
    })

    it('解不了且服务端没有 ffmpeg → blocked', () => {
        expect(decidePlaybackRoute({ ...base, support: 'no', transcodeAvailable: false })).toBe('blocked')
    })
})
