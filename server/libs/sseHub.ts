/**
 * SSE 订阅注册表：维护当前在线的 EventSource 客户端，向它们广播单向事件。
 *
 * 单进程内网部署，订阅关系放内存即可；将来多实例再换 Redis pub/sub。
 * 这里只做「注册 / 注销 / 广播」，连接生命周期由 /api/events/sse 端点负责。
 */
import { randomUUID } from 'node:crypto'

interface SseSubscriber {
    id: string
    controller: ReadableStreamDefaultController
}

const subscribers = new Set<SseSubscriber>()

/** 接入一个订阅，返回其会话 id（注销时用） */
export function addSseSubscriber(controller: ReadableStreamDefaultController): string {
    const id = randomUUID()
    subscribers.add({ id, controller })
    return id
}

/** 断开 / 页面关闭后注销订阅 */
export function removeSseSubscriber(id: string): void {
    for (const sub of subscribers) {
        if (sub.id === id) subscribers.delete(sub)
    }
}

/** 当前订阅数（诊断 / 测试用） */
export function sseSubscriberCount(): number {
    return subscribers.size
}

/**
 * 向所有在线客户端广播一条 SSE 消息。
 *
 * 发送无名事件（不带 `event:` 行），载荷里仍带 `type` 字段，
 * 客户端用单一 onmessage 按 type 分发，和原 WebSocket 消息结构保持一致。
 */
export function broadcastSse(type: string, data: unknown = null): void {
    const payload = `data: ${JSON.stringify({ type, data })}\n\n`
    const encoded = new TextEncoder().encode(payload)
    for (const sub of [...subscribers]) {
        try {
            sub.controller.enqueue(encoded)
        } catch {
            // 连接已关闭且 cancel 未回调：这里顺手剔除，避免死连接堆积在集合里
            subscribers.delete(sub)
        }
    }
}
