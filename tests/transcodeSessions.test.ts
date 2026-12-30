/** 转码会话注册表：名额占用、空闲超时回收。 */
import { afterEach, describe, expect, it } from 'bun:test'
import {
    acquireTranscodeSession,
    closeAllTranscodeSessions,
    listTranscodeSessions,
    sweepIdleTranscodeSessions,
    updateTranscodeSession,
    TRANSCODE_IDLE_TIMEOUT_MS
} from '../server/libs/transcodeSessions.ts'

const base = {
    movieKey: 'k1',
    title: '测试片',
    partIndex: 0,
    partLabel: '全片',
    mode: 'transcode' as const,
    encoder: 'cpu',
    height: 720,
    quality: 'medium'
}

afterEach(() => {
    closeAllTranscodeSessions()
})

describe('空闲超时回收', () => {
    it('长时间无新字节的就绪会话被关闭并让出名额', () => {
        const slot = acquireTranscodeSession(base)
        expect(slot).not.toBeNull()
        updateTranscodeSession(slot!.id, { starting: false, bytes: 1024 })
        // 把活跃时间拨到超时之前
        const stale = Date.now() - TRANSCODE_IDLE_TIMEOUT_MS - 1000
        updateTranscodeSession(slot!.id, { lastActiveAt: stale })

        const closed = sweepIdleTranscodeSessions()
        expect(closed).toBe(1)
        expect(listTranscodeSessions()).toHaveLength(0)
    })

    it('近期有输出字节的会话保留', () => {
        const slot = acquireTranscodeSession(base)
        updateTranscodeSession(slot!.id, { starting: false, bytes: 1024 })
        expect(sweepIdleTranscodeSessions()).toBe(0)
        expect(listTranscodeSessions()).toHaveLength(1)
    })

    it('启动中的会话即使时间偏旧也不参与判死', () => {
        const slot = acquireTranscodeSession(base)
        const stale = Date.now() - TRANSCODE_IDLE_TIMEOUT_MS - 1000
        updateTranscodeSession(slot!.id, { lastActiveAt: stale })
        expect(sweepIdleTranscodeSessions()).toBe(0)
        expect(listTranscodeSessions()).toHaveLength(1)
    })

    it('字节增长时刷新活跃时间', () => {
        const slot = acquireTranscodeSession(base)
        updateTranscodeSession(slot!.id, { starting: false, bytes: 100 })
        const first = listTranscodeSessions()[0].lastActiveAt
        updateTranscodeSession(slot!.id, { bytes: 200 })
        const second = listTranscodeSessions()[0].lastActiveAt
        expect(second).toBeGreaterThanOrEqual(first)
    })
})
