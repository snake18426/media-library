/**
 * 转码空闲会话回收：周期性扫一遍注册表，把长时间没有输出字节的卡死会话关掉，
 * 避免 ffmpeg 挂死 / 断线事件没触发时占住并发名额。
 */
import { sweepIdleTranscodeSessions } from '../libs/transcodeSessions.ts'

const TICK_MS = 30_000

export default defineNitroPlugin(() => {
    const timer = setInterval(() => {
        const closed = sweepIdleTranscodeSessions()
        if (closed > 0) console.warn(`[transcode] 回收 ${closed} 路空闲超时的转码会话`)
    }, TICK_MS)
    // 不要因为这个定时器阻止进程退出
    timer.unref?.()
})
