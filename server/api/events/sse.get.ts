/**
 * SSE 实时通道：登录后用 EventSource 长连，服务端单向推送扫描 / 刮削 / 任务 / 播放会话等事件。
 *
 * 鉴权走会话 cookie（同源 GET 自动带 cookie），不再需要 WS 握手 token。
 * 心跳用注释行 `: ping`，避免代理掐断空连接；断线由浏览器 EventSource 自动重连，
 * 客户端收到 hello 后做一次全量对账，补齐断线期间漏掉的事件。
 */
import { getSessionFromRequest } from '../../utils/auth.ts'
import { addSseSubscriber, removeSseSubscriber } from '../../libs/sseHub.ts'

export default defineEventHandler((event) => {
    if (!getSessionFromRequest(event)) {
        setResponseStatus(event, 401)
        return { error: true, msg: '请先登录' }
    }

    let subscriberId = ''
    let heartbeat: ReturnType<typeof setInterval> | null = null
    const encoder = new TextEncoder()

    const cleanup = (): void => {
        if (heartbeat) clearInterval(heartbeat)
        removeSseSubscriber(subscriberId)
    }

    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            subscriberId = addSseSubscriber(controller)
            // 握手事件：客户端据此判断连接已建立
            controller.enqueue(encoder.encode('event: hello\ndata: {}\n\n'))
            heartbeat = setInterval(() => {
                try {
                    controller.enqueue(encoder.encode(': ping\n\n'))
                } catch {
                    cleanup()
                }
            }, 25000)
        },
        cancel() {
            cleanup()
        }
    })

    setResponseHeader(event, 'Content-Type', 'text/event-stream; charset=utf-8')
    setResponseHeader(event, 'Cache-Control', 'no-cache, no-transform')
    setResponseHeader(event, 'Connection', 'keep-alive')
    setResponseHeader(event, 'X-Accel-Buffering', 'no')

    // 上游断开（关闭页面 / 断网）时由 ReadableStream 的 cancel 回调清理订阅
    return stream
})
