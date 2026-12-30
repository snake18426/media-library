/**
 * 实时转码会话注册表。
 *
 * 原来 transcode.get.ts 只有一个 activeSessions 数字：能挡住第 4 路，却回答不了
 * 「是哪几部片在转码」，也没有任何关闭入口。这里把名额升级成可查询、可关闭的会话，
 * 供控制台的「正在播放」面板使用。
 *
 * 注意：这是进程内状态。当前 Bun/Nitro 是单进程部署，多实例时需要换成共享存储。
 */
import { randomUUID } from 'node:crypto'
import { sendToClients, wsMessages } from './sendToClients.ts'

/** 会话列表变了就广播一次，控制台「正在播放」面板收到事件后刷新 */
const notifySessionsChanged = (): void => {
    sendToClients(wsMessages.playbackSessions)
}

/** 同时进行的转码上限：每路都要吃 CPU/GPU，超过就明确拒绝而不是拖垮整机 */
export const MAX_TRANSCODE_SESSIONS = 3

/** 一路流多久没有新字节就判死：ffmpeg 卡死 / 断线事件没触发时兜底回收名额 */
export const TRANSCODE_IDLE_TIMEOUT_MS = 60_000

export interface TranscodeSession {
    id: string
    movieKey: string
    movieId?: number
    title: string
    partIndex: number
    partLabel: string
    mode: 'remux' | 'transcode'
    encoder: string
    height: number
    quality: string
    startedAt: number
    /** 已推送的字节数，用来判断这一路是不是卡住了 */
    bytes: number
    /** 最近一次收到输出字节的时间戳，配合空闲超时回收 */
    lastActiveAt: number
    /** true = ffmpeg 还在启动（探测/编码首包），此时关闭只会撤掉名额 */
    starting: boolean
    /** 主动关闭：杀掉 ffmpeg 并让出名额。由 transcode.get.ts 注入 */
    close: () => void
}

/** 给前端的视图：不带函数，避免 Nuxt 序列化报错 */
export type TranscodeSessionView = Omit<TranscodeSession, 'close'>

const sessions = new Map<string, TranscodeSession>()

/**
 * 先占名额再探测/起 ffmpeg。
 * 放在 probe 之前是为了堵住竞态：原来两个请求可能同时通过「数量 < 3」检查，
 * 结果实际起了 4 路。
 */
export function acquireTranscodeSession(
    info: Omit<TranscodeSession, 'id' | 'startedAt' | 'bytes' | 'starting' | 'close'>
): TranscodeSession | null {
    if (sessions.size >= MAX_TRANSCODE_SESSIONS) return null
    const session: TranscodeSession = {
        ...info,
        id: randomUUID(),
        startedAt: Date.now(),
        bytes: 0,
        lastActiveAt: Date.now(),
        starting: true,
        close: () => undefined
    }
    sessions.set(session.id, session)
    notifySessionsChanged()
    return session
}

/** 会话就绪后补上编码器、实际模式等信息，并注入关闭回调；字节增长时刷新活跃时间 */
export function updateTranscodeSession(id: string, patch: Partial<TranscodeSession>): void {
    const session = sessions.get(id)
    if (!session) return
    if (patch.bytes !== undefined && patch.bytes > session.bytes) session.lastActiveAt = Date.now()
    Object.assign(session, patch)
}

/** 播放自然结束 / 连接断开：只撤名额，不再重复杀进程 */
export function unregisterTranscodeSession(id: string): void {
    if (sessions.delete(id)) notifySessionsChanged()
}

/** 用户主动关闭：先撤名额（防重入），再杀掉这一路的 ffmpeg */
export function closeTranscodeSession(id: string): boolean {
    const session = sessions.get(id)
    if (!session) return false
    sessions.delete(id)
    notifySessionsChanged()
    try {
        session.close()
    } catch {
        // 进程可能已经退出
    }
    return true
}

export function closeAllTranscodeSessions(): number {
    const ids = [...sessions.keys()]
    for (const id of ids) closeTranscodeSession(id)
    return ids.length
}

/**
 * 回收空闲超时的会话：ffmpeg 卡死、连接关闭事件没触发时，避免名额被长期占住。
 * 启动中的会话（starting）不参与判死，留给编码器自身的启动超时处理。
 * 返回被关闭的会话数。
 */
export function sweepIdleTranscodeSessions(now: number = Date.now()): number {
    const stale: string[] = []
    for (const session of sessions.values()) {
        if (session.starting) continue
        if (now - session.lastActiveAt > TRANSCODE_IDLE_TIMEOUT_MS) stale.push(session.id)
    }
    for (const id of stale) closeTranscodeSession(id)
    return stale.length
}

export function listTranscodeSessions(): TranscodeSessionView[] {
    return [...sessions.values()]
        .map(({ close: _close, ...view }) => view)
        .sort((a, b) => a.startedAt - b.startedAt)
}
