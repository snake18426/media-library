/** 向所有已鉴权的在线 SSE 客户端广播事件。 */
import { broadcastSse } from './sseHub.ts'

/**
 * 向所有在线 SSE 客户端广播消息。
 * @param type 消息类型（scanning / scan-complete / scraping / ...）
 * @param data 影片数据；进度类消息可为 null
 */
export function sendToClients(type: string, data: unknown = null): void {
    broadcastSse(type, data)
}

export const wsMessages = {
    scanning: 'scanning',
    scanComplete: 'scan-complete',
    scraping: 'scraping',
    scrapeComplete: 'scrape-complete',
    /** 任务异常结束（未走完流程），客户端据此刷新列表并提示失败 */
    taskFailed: 'task-failed',
    optimizingMetadata: 'optimizing-metadata',
    metadataOptimized: 'metadata-optimized',
    /** 播放会话列表发生变化（开播 / 关播 / 关闭一路），客户端刷新「正在播放」面板 */
    playbackSessions: 'playback-sessions'
}
