/** 转码参数与可播性判断。 */
import { describe, expect, it } from 'bun:test'
import { buildTranscodeArgs, canHardwareDecode, isDirectPlayable } from '../server/libs/ffmpeg.ts'
import { normalizePlaybackSettings } from '../server/service/settings/playback.ts'

const probe = (over: Partial<{ videoCodec: string; audioCodec: string }> = {}) => ({
    duration: 120,
    width: 1920,
    height: 1080,
    videoCodec: 'h264',
    audioCodec: 'aac',
    hasAudio: true,
    bitrate: 5_000_000,
    ...over
})

describe('isDirectPlayable', () => {
    it('mp4 + h264 + aac 可以直连', () => {
        expect(isDirectPlayable('a.mp4', probe())).toBe(true)
    })

    it('mkv 即使装着 h264 也不冒险直连', () => {
        expect(isDirectPlayable('a.mkv', probe())).toBe(false)
    })

    it('hevc / avi / rmvb 需要转码', () => {
        expect(isDirectPlayable('a.mp4', probe({ videoCodec: 'hevc' }))).toBe(false)
        expect(isDirectPlayable('a.avi', probe())).toBe(false)
        expect(isDirectPlayable('a.rmvb', probe())).toBe(false)
    })

    it('没有探测结果时只看容器，避免把整库误判为不可播', () => {
        expect(isDirectPlayable('a.mp4', probe({ videoCodec: '', audioCodec: '' }))).toBe(true)
        expect(isDirectPlayable('a.mkv', probe({ videoCodec: '', audioCodec: '' }))).toBe(false)
    })

    it('ac3 等浏览器不支持的音轨也要转码', () => {
        expect(isDirectPlayable('a.mp4', probe({ audioCodec: 'ac3' }))).toBe(false)
    })
})

describe('buildTranscodeArgs', () => {
    it('首帧参数包含关键配置，且输出到管道', () => {
        const args = buildTranscodeArgs('D:/a.mkv', 0, 'medium', true)
        expect(args).toContain('libx264')
        expect(args).toContain('aac')
        expect(args).toContain('frag_keyframe+empty_moov+default_base_moof')
        expect(args[args.length - 1]).toBe('pipe:1')
        // 起点为 0 时不加 -ss，避免多余的定位开销
        expect(args.includes('-ss')).toBe(false)
    })

    it('起点大于 0 时把 -ss 放在 -i 之前做快速定位', () => {
        const args = buildTranscodeArgs('D:/a.mkv', 600, 'high', true)
        const ss = args.indexOf('-ss')
        const input = args.indexOf('-i')
        expect(ss).toBeGreaterThanOrEqual(0)
        expect(ss).toBeLessThan(input)
        expect(args[ss + 1]).toBe('600')
    })

    it('无音轨时用 -an，不生成空音轨', () => {
        const args = buildTranscodeArgs('D:/a.mp4', 0, 'low', false)
        expect(args).toContain('-an')
        expect(args.includes('-c:a')).toBe(false)
    })

    it('分辨率由 maxHeight 决定，0 表示不缩放', () => {
        expect(buildTranscodeArgs('a.mp4', 0, 'high', true).join(' ')).not.toContain('scale=')
        expect(buildTranscodeArgs('a.mp4', 0, 'high', true, 'cpu', 0, false, 720).join(' ')).toContain('min(720')
        expect(buildTranscodeArgs('a.mp4', 0, 'low', true, 'cpu', 0, false, 480).join(' ')).toContain('min(480')
    })

    it('画质档位只管量化，不再影响高度', () => {
        const high = buildTranscodeArgs('a.mp4', 0, 'high', true, 'cpu', 0, false, 1080)
        const low = buildTranscodeArgs('a.mp4', 0, 'low', true, 'cpu', 0, false, 1080)
        expect(high.join(' ')).toContain('min(1080')
        expect(low.join(' ')).toContain('min(1080')
    })

    it('转码默认按倍速限流，避免一路超前转完整个片', () => {
        const args = buildTranscodeArgs('a.mp4', 0, 'medium', true)
        const rateIndex = args.indexOf('-readrate')
        expect(rateIndex).toBeGreaterThanOrEqual(0)
        expect(Number(args[rateIndex + 1])).toBeGreaterThan(0)
        expect(rateIndex).toBeLessThan(args.indexOf('-i'))
    })
})

describe('硬件编码器参数', () => {
    it('AMF 用 CQP，并按实测把 QP 抬高 3/5 对齐 x264 码率', () => {
        const args = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'amf')
        expect(args).toContain('h264_amf')
        expect(args[args.indexOf('-rc') + 1]).toBe('cqp')
        expect(Number(args[args.indexOf('-qp_i') + 1])).toBe(26)
        expect(Number(args[args.indexOf('-qp_p') + 1])).toBe(28)
    })

    it('NVENC 用 vbr + cq 模式，并强制 IDR 便于拖动定位', () => {
        const args = buildTranscodeArgs('a.mp4', 0, 'high', true, 'nvenc')
        expect(args).toContain('h264_nvenc')
        expect(args[args.indexOf('-rc') + 1]).toBe('vbr')
        expect(args).toContain('-forced-idr')
    })

    it('VAAPI 需要渲染节点和 hwupload，缩放在前', () => {
        const args = buildTranscodeArgs('a.mp4', 0, 'low', true, 'vaapi', 0, false, 720)
        expect(args).toContain('-vaapi_device')
        const filter = args[args.indexOf('-vf') + 1]
        expect(filter.startsWith('scale=')).toBe(true)
        expect(filter.endsWith('format=nv12,hwupload')).toBe(true)
    })

    it('原画（maxHeight=0）时 VAAPI 只做 format + hwupload', () => {
        const args = buildTranscodeArgs('a.mp4', 0, 'low', true, 'vaapi')
        expect(args[args.indexOf('-vf') + 1]).toBe('format=nv12,hwupload')
    })

    it('硬件编码器也输出 fMP4，供 MSE 消费', () => {
        const args = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'amf')
        expect(args).toContain('frag_keyframe+empty_moov+default_base_moof')
        expect(args[args.length - 1]).toBe('pipe:1')
    })

    it('QSV 固定 nv12，使用码率模式并指定渲染节点与低功耗', () => {
        const args = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'qsv')
        expect(args).toContain('h264_qsv')
        expect(args[args.indexOf('-pix_fmt') + 1]).toBe('nv12')
        expect(args).not.toContain('-global_quality')
        expect(args).not.toContain('-look_ahead')
        expect(args[args.indexOf('-b:v') + 1]).toBe('5000000')
        expect(args[args.indexOf('-maxrate') + 1]).toBe('5000000')
        expect(args[args.indexOf('-bufsize') + 1]).toBe('10000000')
        if (process.platform === 'linux') {
            expect(args[args.indexOf('-qsv_device') + 1]).toBeTruthy()
            expect(args.indexOf('-qsv_device')).toBeLessThan(args.indexOf('-i'))
            expect(args[args.indexOf('-low_power') + 1]).toBe('1')
        }
    })

    it('QSV 目标码率按输出高度与画质缩放', () => {
        const high = buildTranscodeArgs('a.mp4', 0, 'high', true, 'qsv', 0, false, 0, 1080)
        expect(high[high.indexOf('-b:v') + 1]).toBe('10000000')
        const scaled = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'qsv', 0, false, 720, 1080)
        expect(scaled[scaled.indexOf('-b:v') + 1]).toBe('3333000')
        const small = buildTranscodeArgs('a.mp4', 0, 'low', true, 'qsv', 0, false, 480, 0)
        expect(small[small.indexOf('-b:v') + 1]).toBe('1111000')
        const capped = buildTranscodeArgs('a.mp4', 0, 'high', true, 'qsv', 0, false, 0, 4320)
        expect(capped[capped.indexOf('-b:v') + 1]).toBe('20000000')
    })

    it('Linux 硬件编码器可启用硬解，且硬解参数位于输入之前', () => {
        const qsv = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'qsv', 0, false, 0, 1080, true)
        const vaapi = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'vaapi', 0, false, 0, 1080, true)
        const cpu = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'cpu', 0, false, 0, 1080, true)
        if (process.platform === 'linux') {
            expect(qsv).toContain('-hwaccel')
            expect(qsv[qsv.indexOf('-hwaccel') + 1]).toBe('qsv')
            expect(qsv.indexOf('-hwaccel')).toBeLessThan(qsv.indexOf('-i'))
            expect(vaapi).toContain('-hwaccel')
            expect(vaapi[vaapi.indexOf('-hwaccel') + 1]).toBe('vaapi')
            expect(vaapi.indexOf('-hwaccel')).toBeLessThan(vaapi.indexOf('-i'))
        }
        expect(cpu).not.toContain('-hwaccel')
    })

    it('硬件解码只接受支持的编码，其他编码 / 平台自动退回软解', () => {
        if (process.platform === 'linux') {
            expect(canHardwareDecode('qsv', 'h264')).toBe(true)
            expect(canHardwareDecode('vaapi', 'hevc')).toBe(true)
        }
        expect(canHardwareDecode('qsv', 'rmvb')).toBe(false)
        expect(canHardwareDecode('cpu', 'h264')).toBe(false)
        expect(canHardwareDecode('nvenc', 'h264')).toBe(false)
    })

    it('全 GPU 路径：硬解 + GPU 缩放 + 硬编，不把帧传回 CPU', () => {
        const qsv = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'qsv', 0, false, 720, 1080, true, 1920, true)
        const vaapi = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'vaapi', 0, false, 720, 1080, true, 1920, true)
        if (process.platform !== 'linux') return
        expect(qsv[qsv.indexOf('-hwaccel_output_format') + 1]).toBe('qsv')
        expect(qsv[qsv.indexOf('-vf') + 1]).toBe('scale_qsv=w=1280:h=720:format=nv12')
        expect(qsv).not.toContain('-pix_fmt')
        expect(vaapi[vaapi.indexOf('-hwaccel_output_format') + 1]).toBe('vaapi')
        expect(vaapi[vaapi.indexOf('-vf') + 1]).toBe('scale_vaapi=w=1280:h=720:format=nv12')
        expect(vaapi.join(' ')).not.toContain('hwupload')
        expect(vaapi).not.toContain('-pix_fmt')

        const qsvNoScale = buildTranscodeArgs('a.mp4', 0, 'medium', true, 'qsv', 0, false, 0, 1080, true, 1920, true)
        expect(qsvNoScale[qsvNoScale.indexOf('-vf') + 1]).toBe('scale_qsv=format=nv12')
    })
})

describe('normalizePlaybackSettings', () => {
    it('非法画质回落到 720p', () => {
        expect(normalizePlaybackSettings({ quality: 'ultra' as never }).quality).toBe('medium')
    })

    it('缺省字段补齐默认值', () => {
        expect(normalizePlaybackSettings(undefined)).toEqual({ transcodeEnabled: false, quality: 'medium', maxHeight: 0, encoder: 'auto' })
    })

    it('非法分辨率回落到原画', () => {
        expect(normalizePlaybackSettings({ maxHeight: 999 }).maxHeight).toBe(0)
        expect(normalizePlaybackSettings({ maxHeight: 720 }).maxHeight).toBe(720)
    })

    it('非法编码器回落到 auto', () => {
        expect(normalizePlaybackSettings({ encoder: 'voodoo' as never }).encoder).toBe('auto')
        expect(normalizePlaybackSettings({ encoder: 'amf' }).encoder).toBe('amf')
    })
})
