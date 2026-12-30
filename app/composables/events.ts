/**
 * 全局 SSE 客户端：EventSource 长连，接收扫描 / 刮削 / 任务 / 播放会话等单向事件。
 *
 * 同源 GET 自动带会话 cookie，不需要单独握手 token；断线由浏览器 EventSource 自动重连，
 * 重连后收到 hello 事件做一次全量对账，补齐断线期间漏掉的消息。
 *
 * 响应式状态由 App.vue 在 setup 阶段取好后通过 deps 注入，事件回调里不再直接调用
 * Nuxt composable（回调不在 setup 上下文，直接调会触发 E1001 警告）。
 */
import type { Ref } from 'vue'

const EVENTS_URL = '/api/events/sse'

type EventMessageType =
    | ''
    | 'scanning'
    | 'scan-complete'
    | 'scraping'
    | 'scrape-complete'
    | 'task-failed'
    | 'optimizing-metadata'
    | 'metadata-optimized'
    | 'playback-sessions'

interface SseMessage {
    type: EventMessageType | string
    data: MovieListItem | null
}

export interface EventChannelDeps {
    /** 当前路由名（回调里只读判断，取 getter 避免在回调里调 useRoute） */
    routeName: () => string | undefined
    notice: Ref<string>
    scanState: Ref<string>
    movieList: Ref<MovieListItem[]>
    waitVideoList: Ref<MovieListItem[]>
    listRevision: Ref<number>
    sessionRevision: Ref<number>
}

let source: EventSource | null = null
let deps: EventChannelDeps | null = null
/** 是否已经经历过一次握手：用于区分首次连接与断线重连 */
let everOpened = false

/** 提示去重：同一条完成提示在 3 秒内只弹一次。 */
let lastToast = { key: '', at: 0 }
const notifyOnce = async (key: string, text: string, type: 'success' | 'error' = 'success'): Promise<void> => {
    const now = Date.now()
    if (lastToast.key === key && now - lastToast.at < 3000) return
    lastToast = { key, at: now }
    if (type === 'error') {
        await MessagePlugin.error(text)
        return
    }
    await MessagePlugin.success(text)
}

const imageUrl = (data: MovieListItem, libraryPage: boolean): string => {
    const source = libraryPage ? 'movie' : 'video'
    const type = data.uncensored ? 'uncensored' : 'censored'
    return `/api/image/${source}?type=${type}&name=fanart&key=${encodeURIComponent(data.id)}`
}

const handleMessage = (msg: SseMessage): void => {
    if (!deps) return
    const { notice, scanState, movieList, waitVideoList, listRevision, sessionRevision } = deps
    const libraryPage = deps.routeName() === 'Library'
    const type = msg.type
    // 心跳回包不参与状态机，否则顶部工作状态会被写成 “处理中”
    scanState.value = type
    const data = msg.data

    if (type === 'scanning' && data) {
        notice.value = `扫描到【${data.sourceFileName}】...`
        return
    }
    if (type === 'scan-complete') {
        listRevision.value += 1
        void notifyOnce('scan-complete', '扫描完成')
        notice.value = ''
        return
    }
    if (type === 'scraping' && data) {
        const list = libraryPage ? movieList : waitVideoList
        const index = list.value.findIndex((item) => item.id === data?.id)
        if (index >= 0) {
            list.value[index] = {
                ...data!,
                fanartSrc: imageUrl(data!, libraryPage),
                posterSrc: `/api/image/${libraryPage ? 'movie' : 'video'}?type=${data!.uncensored ? 'uncensored' : 'censored'}&name=poster&key=${encodeURIComponent(data!.id)}`
            }
        }
        return
    }
    if (type === 'scrape-complete') {
        // 整理完成：待整理列表里已移走的影片要从表格消失，必须重新拉列表
        listRevision.value += 1
        // 影片详情页自己轮询任务进度，会弹更具体的提示，这里不再重复弹一条全局的
        const onMoviePage = (deps.routeName() ?? '').startsWith('movie')
        if (!onMoviePage) void notifyOnce('scrape-complete', '整理完成')
        return
    }
    if (type === 'task-failed') {
        listRevision.value += 1
        void notifyOnce('task-failed', '任务异常结束，原因见「系统设置 → 任务与日志」', 'error')
        return
    }
    if (type === 'playback-sessions') {
        sessionRevision.value += 1
    }
}

const closeSource = (): void => {
    if (source) {
        source.onopen = null
        source.onmessage = null
        source.onerror = null
        source.close()
        source = null
    }
}

const connect = (): void => {
    // 幂等：连接仍可用时直接复用，避免重复订阅导致同一条消息被消费多次
    if (source && (source.readyState === EventSource.OPEN || source.readyState === EventSource.CONNECTING)) return
    closeSource()

    source = new EventSource(EVENTS_URL)
    source.onmessage = (event: MessageEvent<string>) => {
        try {
            handleMessage(JSON.parse(event.data) as SseMessage)
        } catch {
            /* 非法消息忽略 */
        }
    }
    // 握手事件：只有断线重连后才做全量对账；首次连接页面刚拉过数据，不再重复刷一遍
    source.addEventListener('hello', () => {
        if (everOpened && deps) deps.listRevision.value += 1
        everOpened = true
    })
    // 连接异常由浏览器自动重连，这里不做手动退避
    source.onerror = () => {}
}

/** 建立 SSE 连接（登录页 / 设置页不连）；deps 由 setup 注入 */
const initEvents = (channelDeps: EventChannelDeps): void => {
    deps = channelDeps
    connect()
}

/** 断开 SSE 连接 */
const closeEvents = (): void => closeSource()

/** 连接是否可用（连接中或已打开） */
const isEventsOpen = (): boolean =>
    !!source && (source.readyState === EventSource.OPEN || source.readyState === EventSource.CONNECTING)

export { initEvents, closeEvents, isEventsOpen }
