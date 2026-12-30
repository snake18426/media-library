<!-- 任务页：上面是最近刮削记录（点开看单部片的日志），下面是任务队列（日志改成按需弹窗）。 -->
<template>
    <div class="page-shell tasks-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">任务</h1>
                <p class="page-subtitle">按批次看进度与结果，按片看每一次刮削的明细。</p>
            </div>
            <div class="header-actions">
                <TButton size="small" variant="outline" :loading="loading" @click="load">刷新</TButton>
            </div>
        </header>

        <!-- 手动操作：与列表区分开成一张卡片，状态徽标和动作按钮放同一行 -->
        <section class="surface-panel task-actions-panel">
            <span class="run-chip" :class="{ 'is-busy': runningCount > 0 }">
                <i />{{ runningCount ? `${runningCount} 个执行中` : '空闲' }}
            </span>
            <div class="task-actions-group">
                <TDropdown :options="actorMenu" trigger="click" :max-column-width="220" @click="onActorMenu">
                    <TButton size="small" variant="outline" :loading="refreshingActors">
                        更新演员资料
                        <template #suffix><ChevronDownIcon /></template>
                    </TButton>
                </TDropdown>
                <TButton size="small" variant="outline" :loading="checkingIntegrity" @click="runIntegrity">完整性核对</TButton>
                <TButton size="small" variant="outline" :loading="exporting" @click="exportDb">备份数据库</TButton>
            </div>
        </section>

        <section class="task-metrics">
            <div class="surface-panel metric">
                <span class="metric-label">执行中</span>
                <strong class="is-busy">{{ runningCount }}</strong>
                <span class="metric-note">排队 + 运行</span>
            </div>
            <div class="surface-panel metric">
                <span class="metric-label">刮削成功</span>
                <strong class="is-ok">{{ recordSuccess }}</strong>
                <span class="metric-note">最近 {{ records.length }} 条内</span>
            </div>
            <div class="surface-panel metric">
                <span class="metric-label">刮削失败</span>
                <strong class="is-bad">{{ recordFailure }}</strong>
                <span class="metric-note">展开任务可看是哪几片</span>
            </div>
            <div class="surface-panel metric">
                <span class="metric-label">待人工确认</span>
                <strong :class="{ 'is-busy': pendingConfirm > 0 }">{{ pendingConfirm }}</strong>
                <span class="metric-note">演员有歧义被跳过</span>
            </div>
        </section>

        <!-- 实时播放：转码名额有限，这里能看到是哪几部在占，并直接关掉 -->
        <section class="surface-panel playback-panel">
            <div class="panel-header">
                <h2>正在播放 <span>{{ sessions.length }} / {{ sessionMax }}</span></h2>
                <div class="session-actions">
                    <TButton size="small" variant="text" :loading="sessionsLoading" @click="loadSessions">刷新</TButton>
                    <TButton v-if="sessions.length" size="small" variant="outline" theme="danger" :loading="closingAll" @click="closeAllSessions">
                        全部关闭
                    </TButton>
                </div>
            </div>

            <div v-if="!sessions.length" class="panel-empty">
                <strong>当前没有转码播放</strong>
                <p>原画直连不占名额；只有走「重封装 / 转码」的播放才会出现在这里。</p>
            </div>

            <ul v-else class="session-list">
                <li v-for="session in sessions" :key="session.id" class="session-item">
                    <span class="session-dot" :class="{ 'is-starting': session.starting }" />
                    <NuxtLink :to="`/movie/${session.movieId || session.movieKey}`" class="session-title" :title="session.title">
                        {{ session.title }}
                    </NuxtLink>
                    <span class="session-mode">
                        {{ session.mode === 'remux' ? '重封装' : `转码 · ${session.height ? `${session.height}p` : '原尺寸'} · 质量${qualityLabel(session.quality)}` }}
                        <em v-if="session.encoder">{{ session.encoder }}</em>
                    </span>
                    <span class="session-time">{{ sessionClock(session) }}<em v-if="session.bytes"> · {{ sessionBytes(session.bytes) }}</em></span>
                    <TButton class="session-close" size="small" variant="text" theme="danger" :loading="closingId === session.id" @click="closeSession(session)">
                        关闭
                    </TButton>
                </li>
            </ul>

            <p class="session-foot">播放结束或关掉页面会自动释放名额；点「关闭」会立刻中断这一路播放。</p>
        </section>

        <!-- 视角切换：批次 / 片 -->
        <div class="view-bar">
            <div class="segmented" role="group" aria-label="查看方式">
                <button type="button" :class="{ 'is-active': view === 'tasks' }" @click="view = 'tasks'">按批次</button>
                <button type="button" :class="{ 'is-active': view === 'records' }" @click="view = 'records'">按片查看</button>
            </div>
            <span class="view-hint">
                {{ view === 'tasks' ? '点任务行展开：这一批处理过的片，失败排在最前' : '跨批次的时间线，每页 15 条' }}
            </span>
        </div>

        <!-- 批次视图：一行一个任务，展开就是片级结果 -->
        <section v-if="view === 'tasks'" class="surface-panel task-panel">
            <div v-if="!tasks.length" class="panel-empty">
                <strong>还没有任务记录</strong>
                <p>扫描、刮削与更新演员资料都会在这里排进队列。</p>
            </div>

            <ul v-else class="task-list">
                <li v-for="task in pagedTasks" :key="task.id" class="task-item">
                    <div class="task-row" :class="{ 'is-open': expandedId === task.id }" @click="toggleExpand(task)">
                        <ChevronRightIcon class="task-caret" :class="{ 'is-open': expandedId === task.id }" />
                        <span class="task-kind">{{ kindLabel(task.type) }}</span>
                        <span class="badge" :class="`is-${taskBadge(task.status)}`" :title="task.error || ''">{{ statusText(task.status) }}</span>
                        <span class="task-stage">{{ stageCell(task) }}</span>
                        <span class="task-progress-cell">
                            <span class="task-bar"><i :style="{ width: `${Math.min(100, task.progress || 0)}%` }" /></span>
                            <em class="task-progress">{{ task.progress || 0 }}%</em>
                        </span>
                        <!-- 这一格始终存在：条件渲染会让后面的列整体左移，「日志」跟着串位 -->
                        <span class="task-stat">
                            <template v-if="task.stats">
                                {{ task.stats.success }}/{{ task.stats.total }}
                                <template v-if="task.stats.skipped"> · 跳过 {{ task.stats.skipped }}</template>
                                <template v-if="task.stats.failure"> · 失败 {{ task.stats.failure }}</template>
                            </template>
                        </span>
                        <span class="task-time">{{ formatTime(task.finishedAt || task.createdAt) }}</span>
                        <!-- 操作区固定三槽，缺项留空位：每一行的「日志」都落在同一列 -->
                        <span class="task-actions" @click.stop>
                            <span class="action-slot">
                                <TButton v-if="task.stats?.skippedItems?.length" size="small" variant="text" @click="openSkipped(task)">
                                    跳过名单
                                </TButton>
                            </span>
                            <span class="action-slot">
                                <TButton
                                    v-if="['failure', 'cancelled'].includes(task.status)"
                                    size="small"
                                    variant="text"
                                    :loading="acting === task.id"
                                    @click="retry(task)"
                                >
                                    重试
                                </TButton>
                                <TButton v-else-if="task.status === 'running'" size="small" variant="text" :loading="acting === task.id" @click="cancel(task)">
                                    停止
                                </TButton>
                                <TButton v-else-if="task.status === 'queued'" size="small" variant="text" :loading="acting === task.id" @click="cancel(task)">
                                    取消
                                </TButton>
                            </span>
                            <span class="action-slot">
                                <TButton size="small" variant="text" @click="openLogs(task)">日志</TButton>
                            </span>
                        </span>
                    </div>

                    <!-- 展开：这一批的片级结果 -->
                    <div v-if="expandedId === task.id" class="task-detail">
                        <div v-if="task.type === 'integrity'" class="integrity-detail">
                            <p v-if="!task.stats?.missing?.length && !task.stats?.orphans?.length" class="task-detail-empty">条目与磁盘文件一致，没有缺失或孤儿文件</p>
                            <div v-if="task.stats?.missing?.length" class="integrity-group">
                                <h3>条目文件缺失（{{ task.stats.missing.length }}）</h3>
                                <ul>
                                    <li v-for="item in task.stats.missing" :key="item.id" :title="item.filePath">
                                        <span class="code-text">{{ item.code || item.title || item.id }}</span>
                                        <span class="integrity-path">{{ item.filePath }}</span>
                                    </li>
                                </ul>
                            </div>
                            <div v-if="task.stats?.orphans?.length" class="integrity-group">
                                <h3>磁盘孤儿文件（{{ task.stats.orphans.length }}）</h3>
                                <ul>
                                    <li v-for="file in task.stats.orphans" :key="file" :title="file">
                                        <span class="integrity-path">{{ file }}</span>
                                    </li>
                                </ul>
                            </div>
                        </div>
                        <template v-else>
                        <p v-if="expandedLoading" class="task-detail-empty">正在读取这一批的明细…</p>
                        <p v-else-if="!expandedRecords.length" class="task-detail-empty">这一批还没有片级记录（可能刚入队，或没有可处理的片）</p>
                        <table v-else class="records-table is-compact">
                            <thead>
                                <tr>
                                    <th class="col-status">结果</th>
                                    <th class="col-code">番号</th>
                                    <th class="col-title">标题</th>
                                    <th class="col-time">处理时间</th>
                                    <th class="col-logs">日志</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="record in expandedRecords" :key="`${record.taskId}-${record.code}`" class="record-row" @click="openRecord(record)">
                                    <td class="col-status">
                                        <span class="badge" :class="`is-${record.status}`">{{ statusLabel(record.status) }}</span>
                                    </td>
                                    <td class="col-code code-text">{{ record.code }}</td>
                                    <td class="col-title" :title="record.title">{{ record.title || '—' }}</td>
                                    <td class="col-time">{{ formatTime(record.finishedAt) }}</td>
                                    <td class="col-logs">{{ record.logs }} 行</td>
                                </tr>
                            </tbody>
                        </table>
                        </template>
                    </div>
                </li>
            </ul>

            <div v-if="tasks.length > TASK_PAGE_SIZE" class="pager">
                <span class="pager-total">共 {{ tasks.length }} 条任务</span>
                <TButton size="small" variant="text" :disabled="taskPage <= 1" @click="taskPage -= 1">上一页</TButton>
                <span class="pager-index">{{ taskPage }} / {{ taskPageCount }}</span>
                <TButton size="small" variant="text" :disabled="taskPage >= taskPageCount" @click="taskPage += 1">下一页</TButton>
            </div>
        </section>

        <!-- 片视图：跨批次的时间线 -->
        <section v-else class="surface-panel records-panel">
            <div class="panel-header">
                <h2>刮削记录</h2>
                <span>{{ recordRange }} · 最近优先</span>
            </div>
            <div v-if="!records.length" class="panel-empty">
                <TaskIcon class="empty-icon" />
                <strong>还没有刮削记录</strong>
                <p>去「扫描导入 · 整理」跑一次刮削，这里会按番号列出来。</p>
            </div>

            <div v-else class="records-wrap">
                <table class="records-table">
                    <thead>
                        <tr>
                            <th class="col-time">时间</th>
                            <th class="col-code">番号</th>
                            <th class="col-title">标题</th>
                            <th class="col-status">结果</th>
                            <th class="col-logs">日志</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="record in records" :key="`${record.taskId}-${record.code}`" class="record-row" @click="openRecord(record)">
                            <td class="col-time">{{ formatTime(record.finishedAt) }}</td>
                            <td class="col-code code-text">{{ record.code }}</td>
                            <td class="col-title" :title="record.title">{{ record.title || '—' }}</td>
                            <td class="col-status">
                                <span class="badge" :class="`is-${record.status}`">{{ statusLabel(record.status) }}</span>
                            </td>
                            <td class="col-logs">{{ record.logs }} 行</td>
                        </tr>
                    </tbody>
                </table>

                <div v-if="recordsTotal > RECORD_PAGE_SIZE" class="pager">
                    <span class="pager-total">共 {{ recordsTotal }} 条记录</span>
                    <TButton size="small" variant="text" :disabled="recordPage <= 1" @click="changeRecordPage(recordPage - 1)">上一页</TButton>
                    <span class="pager-index">{{ recordPage }} / {{ recordPageCount }}</span>
                    <TButton size="small" variant="text" :disabled="recordPage >= recordPageCount" @click="changeRecordPage(recordPage + 1)">下一页</TButton>
                </div>
            </div>
        </section>

        <!-- 单条刮削记录：每步日志 -->
        <ClientOnly>
            <TDialog v-model:visible="recordOpen" :header="recordDetail ? `刮削记录 · ${recordDetail.code}` : '刮削记录'" width="720" :footer="false">
                <div v-if="recordDetail" class="record-detail">
                    <dl class="record-meta">
                        <dt>番号</dt>
                        <dd class="code-text">{{ recordDetail.code }}</dd>
                        <dt>标题</dt>
                        <dd>{{ recordDetail.title || '—' }}</dd>
                        <dt>目录</dt>
                        <dd class="record-folder" :title="recordDetail.folder">{{ recordDetail.folder || '—' }}</dd>
                        <dt>日志</dt>
                        <dd>{{ recordDetail.logs.length }} 行</dd>
                    </dl>
                    <ul class="log-list">
                        <li v-for="entry in recordDetail.logs" :key="entry.id" :class="`is-${entry.level}`">
                            <span class="log-at">{{ formatClock(entry.at) }}</span>
                            <span class="log-text"><b>{{ entry.stage }}</b>{{ entry.message }}</span>
                        </li>
                    </ul>
                </div>
                <div v-else class="panel-empty">正在读取…</div>
            </TDialog>
        </ClientOnly>

        <!-- 任务日志（默认不展示，点开才载入） -->
        <ClientOnly>
            <TDialog v-model:visible="logOpen" :header="logTask ? `任务日志 · ${kindLabel(logTask.type)}` : '任务日志'" width="720" :footer="false">
                <div class="record-detail">
                    <p v-if="logTask?.error" class="log-error">{{ logTask.error }}</p>
                    <ul v-if="logEntries.length" class="log-list">
                        <li v-for="entry in logEntries" :key="entry.id" :class="`is-${entry.level}`">
                            <span class="log-at">{{ formatClock(entry.at) }}</span>
                            <span class="log-text"><b>{{ entry.code ? entry.code + ' · ' : '' }}{{ entry.stage }}</b>{{ entry.message }}</span>
                        </li>
                    </ul>
                    <p v-else class="panel-empty">该任务还没有日志</p>
                </div>
            </TDialog>
        </ClientOnly>

        <!-- 演员任务：需要人工确认的名单 -->
        <ClientOnly>
            <TDialog v-model:visible="skippedOpen" header="需要人工确认的演员" width="560" :footer="false">
                <div class="skipped-body">
                    <p class="skipped-lead">下面这些在批量更新时被判为「可能抓错人」，已跳过、没有写库。点名字去演员页手动补全。</p>
                    <ul v-if="skippedItems.length" class="skipped-list">
                        <li v-for="item in skippedItems" :key="item.id">
                            <NuxtLink :to="`/actor/${item.id}`" class="skipped-name" @click="skippedOpen = false">{{ item.name }}</NuxtLink>
                            <span class="skipped-reason">{{ item.reason }}</span>
                        </li>
                    </ul>
                    <p v-else class="panel-empty">没有跳过记录</p>
                </div>
            </TDialog>
        </ClientOnly>
    </div>
</template>

<script setup lang="ts">
import { ChevronDownIcon, ChevronRightIcon, TaskIcon } from 'tdesign-icons-vue-next'

definePageMeta({
    keepalive: true
})
useHead({ title: '任务' })

interface TaskView {
    id: string
    type: 'scan' | 'scrape' | 'actor' | 'integrity'
    status: 'queued' | 'running' | 'success' | 'failure' | 'cancelled'
    stage: string
    progress: number
    retryCount: number
    error: string | null
    createdAt: number
    startedAt?: number
    finishedAt?: number
    stats?: {
        total: number
        success: number
        failure: number
        skipped?: number
        skippedItems?: { id: number; name: string; reason: string }[]
        missing?: { id: string; code: string; title: string; filePath: string }[]
        orphans?: string[]
    }
}

interface ScrapeRecord {
    taskId: string
    code: string
    title: string
    status: 'success' | 'failure' | 'running'
    startedAt: number
    finishedAt: number
    logs: number
}

interface LogEntry {
    id: string
    level: string
    stage: string
    message: string
    code: string
    at: number
}

interface RecordDetail {
    code: string
    title: string
    folder: string
    logs: LogEntry[]
}

/** 正在串流的转码会话，字段与后端 /api/playback/sessions 对齐 */
interface TranscodeSessionView {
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
    bytes: number
    starting: boolean
}

const tasks = ref<TaskView[]>([])
const records = ref<ScrapeRecord[]>([])
const loading = ref(false)

const sessions = ref<TranscodeSessionView[]>([])
const sessionMax = ref(3)
const sessionsLoading = ref(false)
const closingId = ref('')
const closingAll = ref(false)
const now = ref(Date.now())

/** SSE 事件版本号：任务列表 / 播放会话由事件驱动刷新，定时器只做慢速兜底对账 */
const listRevision = useListRevision()
const sessionRevision = useSseSessionRevision()
const scanState = useScanState()

/* 两块列表每页 15 条：任务在内存里切页，刮削记录走服务端分页 */
const TASK_PAGE_SIZE = 15
const RECORD_PAGE_SIZE = 15
const taskPage = ref(1)
const recordPage = ref(1)
const recordsTotal = ref(0)
const taskPageCount = computed(() => Math.max(1, Math.ceil(tasks.value.length / TASK_PAGE_SIZE)))
const recordPageCount = computed(() => Math.max(1, Math.ceil(recordsTotal.value / RECORD_PAGE_SIZE)))
const pagedTasks = computed(() => {
    const start = (taskPage.value - 1) * TASK_PAGE_SIZE
    return tasks.value.slice(start, start + TASK_PAGE_SIZE)
})
const acting = ref('')
const refreshingActors = ref(false)
const checkingIntegrity = ref(false)
const exporting = ref(false)

/** 视角：tasks = 按批次（默认），records = 按片的时间线 */
const view = ref<'tasks' | 'records'>('tasks')
/** 展开的任务与其片级结果（按任务缓存，切来切去不用重复请求） */
const expandedId = ref('')
const expandedLoading = ref(false)
const expandedRecords = ref<ScrapeRecord[]>([])
const recordCache = new Map<string, ScrapeRecord[]>()

const recordOpen = ref(false)
const recordDetail = ref<RecordDetail | null>(null)
const logOpen = ref(false)
const logTask = ref<TaskView | null>(null)
const logEntries = ref<LogEntry[]>([])
const skippedOpen = ref(false)
const skippedItems = ref<{ id: number; name: string; reason: string }[]>([])

const runningCount = computed(() => tasks.value.filter((task) => ['queued', 'running'].includes(task.status)).length)
const recordSuccess = computed(() => records.value.filter((item) => item.status === 'success').length)
const recordFailure = computed(() => records.value.filter((item) => item.status === 'failure').length)
/** 演员任务里被跳过的总数（最近 100 条任务内） */
const pendingConfirm = computed(() => tasks.value.reduce((sum, task) => sum + (task.stats?.skipped || 0), 0))

const kindLabels: Record<string, string> = { scan: '扫描媒体库', scrape: '刮削整理', actor: '更新演员资料', integrity: '完整性核对' }
const kindLabel = (type: string): string => kindLabels[type] || type

const statusLabels: Record<string, string> = { queued: '排队', running: '执行中', success: '成功', failure: '失败', cancelled: '已停止' }
const statusText = (status: string): string => statusLabels[status] || status
/** 记录与任务的状态统一成三种徽标色 */
const taskBadge = (status: string): string => (status === 'success' ? 'success' : ['failure', 'cancelled'].includes(status) ? 'failure' : 'running')

const stageLabels: Record<string, string> = { queued: '等待执行', running: '执行中', done: '完成', failure: '失败', cancelled: '已停止' }
const stageText = (stage: string): string => stageLabels[stage] || stage || '等待开始'
/**
 * 阶段列：还在跑的显示当前阶段，跑完的换成耗时 —— 终态时 stage 和徽标是同一个词，
 * 重复显示没信息量，耗时才是想看的。
 */
const stageCell = (task: TaskView): string => {
    const started = task.startedAt || task.createdAt
    const ended = task.finishedAt
    const finished = ['success', 'failure', 'cancelled'].includes(task.status)
    if (finished && started && ended && ended >= started) {
        const seconds = Math.round((ended - started) / 1000)
        if (seconds < 60) return `用时 ${seconds}s`
        const minutes = Math.floor(seconds / 60)
        return `用时 ${minutes}m${seconds % 60}s`
    }
    return stageText(task.stage)
}

const recordStatusLabels: Record<string, string> = { success: '成功', failure: '失败', running: '未完成' }
const statusLabel = (status: string): string => recordStatusLabels[status] || status

const formatTime = (at: number): string => {
    if (!at) return '—'
    const date = new Date(at)
    const pad = (value: number): string => String(value).padStart(2, '0')
    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
const formatClock = (at: number): string => {
    const date = new Date(at)
    const pad = (value: number): string => String(value).padStart(2, '0')
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** 读一页刮削记录（服务端分页：15 条一页，total 拿来算页数） */
const loadRecords = async (page: number): Promise<void> => {
    const res = await httpGet<{ list: ScrapeRecord[]; total: number }>('/api/task/records', {
        pageSize: RECORD_PAGE_SIZE,
        offset: (Math.max(1, page) - 1) * RECORD_PAGE_SIZE
    })
    if (res.error) return
    records.value = res.list || []
    recordsTotal.value = Number((res as { total?: number }).total) || 0
    // 页码可能因为数据变少越界，按可用页数收一下
    if (recordPage.value > recordPageCount.value) recordPage.value = recordPageCount.value
}

/** 当前页的区间文案，比如「第 16–30 条」 */
const recordRange = computed(() => {
    if (!records.value.length) return '暂无记录'
    const start = (recordPage.value - 1) * RECORD_PAGE_SIZE + 1
    return `第 ${start}–${start + records.value.length - 1} 条 / 共 ${recordsTotal.value} 条`
})

/** 翻页：换页后把列表滚回顶部，省得停在半截 */
const changeRecordPage = async (page: number): Promise<void> => {
    if (page < 1 || page > recordPageCount.value || page === recordPage.value) return
    recordPage.value = page
    await loadRecords(page)
}

const load = async (): Promise<void> => {
    loading.value = true
    const [taskRes] = await Promise.all([httpGet<{ list: TaskView[] }>('/api/task/list'), loadRecords(recordPage.value)])
    loading.value = false
    // 任务状态在变，展开过的片级结果可能过期，清掉缓存
    recordCache.clear()
    if (!taskRes.error) tasks.value = [...(taskRes.list || [])].reverse()
    // 任务条数变化后页码可能越界（比如删了旧任务）
    if (taskPage.value > taskPageCount.value) taskPage.value = taskPageCount.value
}

const qualityLabel = (quality: string): string => ({ high: '高', medium: '中', low: '低' })[quality] || '中'

const sessionBytes = (bytes: number): string => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)}M` : `${Math.max(1, Math.round(bytes / 1024))}K`)

/** 会话持续时间：配合旁边的流量，看数字变化就能判断这一路是不是卡住了 */
const sessionClock = (session: TranscodeSessionView): string => {
    if (session.starting) return '启动中…'
    const seconds = Math.max(0, Math.floor((now.value - session.startedAt) / 1000))
    const minutes = Math.floor(seconds / 60)
    return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

const loadSessions = async (): Promise<void> => {
    sessionsLoading.value = true
    const res = await httpGet<{ list: TranscodeSessionView[]; max: number }>('/api/playback/sessions')
    sessionsLoading.value = false
    if (res.error) return
    sessions.value = res.list || []
    sessionMax.value = Number(res.max) || 3
    now.value = Date.now()
}

const closeSession = async (session: TranscodeSessionView): Promise<void> => {
    closingId.value = session.id
    const res = await httpPost('/api/playback/close', { id: session.id })
    closingId.value = ''
    if (res.error) {
        MessagePlugin.error(res.msg || '关闭失败')
        return
    }
    MessagePlugin.success('已关闭该路播放')
    await loadSessions()
}

const closeAllSessions = async (): Promise<void> => {
    closingAll.value = true
    const res = await httpPost<{ msg?: string }>('/api/playback/close', { all: true })
    closingAll.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '关闭失败')
        return
    }
    MessagePlugin.success(res.msg || '已关闭全部播放')
    await loadSessions()
}

/**
 * 展开 / 收起一个任务：展开时拉这一批的片级结果，失败排在最前。
 * 缓存住结果，来回切视角不会重复打接口。
 */
const toggleExpand = async (task: TaskView): Promise<void> => {
    if (expandedId.value === task.id) {
        expandedId.value = ''
        expandedRecords.value = []
        return
    }
    expandedId.value = task.id
    // 完整性核对的明细直接在 task.stats 里，不拉片级记录
    if (task.type === 'integrity') {
        expandedRecords.value = []
        return
    }
    const cached = recordCache.get(task.id)
    if (cached) {
        expandedRecords.value = cached
        return
    }
    expandedRecords.value = []
    expandedLoading.value = true
    const res = await httpGet<{ list: ScrapeRecord[] }>('/api/task/records', { taskId: task.id, limit: 200 })
    expandedLoading.value = false
    if (expandedId.value !== task.id) return
    const list = res.error ? [] : res.list || []
    // 失败置顶，其余按时间
    const sorted = [...list].sort((a, b) => Number(b.status === 'failure') - Number(a.status === 'failure'))
    recordCache.set(task.id, sorted)
    expandedRecords.value = sorted
}

const openRecord = async (record: ScrapeRecord): Promise<void> => {
    recordDetail.value = null
    recordOpen.value = true
    const res = await httpGet<RecordDetail>('/api/task/record', { taskId: record.taskId, code: record.code })
    if (!res.error) recordDetail.value = res
}

const openLogs = async (task: TaskView): Promise<void> => {
    logTask.value = task
    logEntries.value = []
    logOpen.value = true
    const res = await httpGet<{ list: LogEntry[] }>('/api/log/list', { taskId: task.id, limit: 300 })
    if (!res.error) logEntries.value = res.list || []
}

const openSkipped = (task: TaskView): void => {
    skippedItems.value = task.stats?.skippedItems || []
    skippedOpen.value = true
}

const retry = async (task: TaskView): Promise<void> => {
    acting.value = task.id
    const res = await httpPost('/api/task/retry', { id: task.id })
    acting.value = ''
    if (res.error) {
        MessagePlugin.error(res.msg || '重试失败')
        return
    }
    MessagePlugin.success('已重新排队')
    await load()
}

const cancel = async (task: TaskView): Promise<void> => {
    acting.value = task.id
    const res = await httpPost<{ msg?: string }>('/api/task/cancel', { id: task.id })
    acting.value = ''
    if (res.error) {
        MessagePlugin.error(res.msg || '取消失败')
        return
    }
    // 运行中的任务只能「处理完当前这一位再停」
    MessagePlugin.success(res.msg === 'stopping' ? '已请求停止，当前这一位处理完就结束' : '已取消')
    await load()
}

/**
 * 「更新演员资料」：一次只处理限定位数，剩下的下次再跑。
 * 有歧义的会跳过 —— 那些需要人确认的事情不该在后台替你决定。
 */
const actorMenu = [
    { content: '只补缺资料的（推荐）', value: 'missing' },
    { content: '全部演员都重抓一遍', value: 'all' }
]

const onActorMenu = async (option: { value?: string }): Promise<void> => {
    const mode = option.value === 'all' ? 'all' : 'missing'
    refreshingActors.value = true
    const res = await httpPost<{ target?: number; pending?: number }>('/api/task/actor-refresh', { mode })
    refreshingActors.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '没能启动任务')
        return
    }
    MessagePlugin.success(`已排入 ${res.target} 位演员，串行处理，随时可以在任务行点「停止」`)
    await load()
}

/** 完整性核对：只读比对条目与磁盘文件，明细落在任务展开区 */
const runIntegrity = async (): Promise<void> => {
    checkingIntegrity.value = true
    const res = await httpPost('/api/task/integrity', {})
    checkingIntegrity.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '没能启动核对任务')
        return
    }
    MessagePlugin.success('已排入完整性核对任务')
    await load()
}

/** 下载数据库快照（VACUUM INTO 一致性备份），文件名取响应头里的时间戳 */
const exportDb = async (): Promise<void> => {
    exporting.value = true
    try {
        const res = await fetch('/api/db/export', { credentials: 'same-origin' })
        if (!res.ok) {
            const data = await res.json().catch(() => null as { msg?: string } | null)
            MessagePlugin.error(data?.msg || '导出失败')
            return
        }
        const blob = await res.blob()
        const disposition = res.headers.get('Content-Disposition') || ''
        const match = /filename="([^"]+)"/.exec(disposition)
        const name = match?.[1] || 'library.db'
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = name
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
        URL.revokeObjectURL(url)
        MessagePlugin.success('数据库备份已开始下载')
    } catch {
        MessagePlugin.error('导出失败')
    } finally {
        exporting.value = false
    }
}

/** 首屏加载；SSE 事件驱动刷新，30 秒兜底对账一次 */
let timer: ReturnType<typeof setInterval> | null = null
watch([listRevision, scanState], () => void load())
watch(sessionRevision, () => void loadSessions())
onMounted(async () => {
    await Promise.all([load(), loadSessions()])
    timer = setInterval(() => {
        // 页面在后台时跳过，省得白白发请求
        if (document.visibilityState !== 'visible') return
        now.value = Date.now()
        void loadSessions()
        if (runningCount.value) void load()
    }, 30000)
})
onBeforeUnmount(() => {
    if (timer) clearInterval(timer)
})
</script>

<style scoped>
.tasks-shell {
    gap: 16px;
}

.header-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
}

.task-actions-panel {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px 14px;
    padding: 14px 18px;
}

.task-actions-group {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
}

.run-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 11px;
}

.run-chip i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--app-line-strong);
}

.run-chip.is-busy {
    border-color: var(--app-gold-line);
    color: var(--app-gold-ink);
}

.run-chip.is-busy i {
    background: var(--app-gold);
    box-shadow: 0 0 0 4px rgb(183 121 31 / 14%);
    animation: pulse 1.8s ease-in-out infinite;
}

@keyframes pulse {
    50% {
        opacity: 0.45;
    }
}

/* 正在播放：会话面板 */
.playback-panel .panel-header h2 span {
    margin-left: 6px;
    color: var(--app-faint);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
}

.session-actions {
    display: flex;
    align-items: center;
    gap: 6px;
}

.session-list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.session-item {
    display: grid;
    grid-template-columns: 8px minmax(0, 1fr) minmax(160px, 230px) 116px 60px;
    align-items: center;
    gap: 10px;
    padding: 10px 18px;
    border-bottom: 1px solid var(--app-line);
    font-size: 12px;
}

.session-item:last-child {
    border-bottom: 0;
}

.session-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--app-gold);
    box-shadow: 0 0 0 4px rgb(183 121 31 / 14%);
}

.session-dot.is-starting {
    background: var(--app-line-strong);
    box-shadow: none;
    animation: pulse 1.8s ease-in-out infinite;
}

.session-title {
    overflow: hidden;
    color: var(--app-ink);
    font-weight: 500;
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.session-title:hover {
    color: var(--app-gold-ink);
    text-decoration: underline;
}

.session-mode {
    overflow: hidden;
    color: var(--app-muted);
    font-size: 11.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.session-mode em {
    margin-left: 6px;
    color: var(--app-faint);
    font-style: normal;
}

.session-time {
    color: var(--app-faint);
    font-family: var(--font-mono);
    font-size: 11px;
    text-align: right;
    white-space: nowrap;
}

.session-time em {
    font-style: normal;
}

.session-foot {
    margin: 0;
    padding: 8px 18px 10px;
    border-top: 1px solid var(--app-line);
    color: var(--app-faint);
    font-size: 11px;
}

/* 指标行 */
.task-metrics {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
}

.metric {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 14px 16px;
}

.metric-label {
    color: var(--app-faint);
    font-size: 11px;
}

.metric strong {
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.02em;
}

.metric strong.is-busy {
    color: var(--app-gold);
}

.metric strong.is-ok {
    color: #3f9d6d;
}

.metric strong.is-bad {
    color: #b4482c;
}

.metric-note {
    color: var(--app-faint);
    font-size: 11px;
}

/* 面板通用 */
.panel-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 18px 10px;
    border-bottom: 1px solid var(--app-line);
}

.panel-header h2 {
    margin: 0;
    color: var(--app-ink);
    font-size: 13px;
    font-weight: 600;
}

.panel-header span {
    color: var(--app-faint);
    font-size: 11px;
}

.panel-empty {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 26px 18px;
    color: var(--app-faint);
    font-size: 12px;
}

.panel-empty strong {
    color: var(--app-ink-soft);
    font-size: 13px;
}

.panel-empty p {
    margin: 0;
}

/* 刮削记录表格 */
.records-wrap {
    overflow-x: auto;
}

.records-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
}

.records-table th {
    padding: 8px 12px;
    border-bottom: 1px solid var(--app-line);
    color: var(--app-faint);
    font-size: 11px;
    font-weight: 500;
    text-align: left;
    white-space: nowrap;
}

.records-table td {
    padding: 9px 12px;
    border-bottom: 1px solid var(--app-line);
    color: var(--app-ink-soft);
    vertical-align: middle;
}

.record-row {
    cursor: pointer;
    transition: background 120ms ease;
}

.record-row:hover {
    background: var(--app-gold-wash);
}

.col-time {
    width: 116px;
    color: var(--app-faint);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.col-code {
    width: 150px;
    white-space: nowrap;
}

.col-title {
    max-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.col-status {
    width: 84px;
}

.col-logs {
    width: 70px;
    color: var(--app-faint);
    text-align: right;
    white-space: nowrap;
}

/* 状态徽标 */
.badge {
    display: inline-block;
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 11px;
    line-height: 1.7;
    white-space: nowrap;
}

.badge.is-success {
    background: rgb(63 157 109 / 12%);
    color: #2f7d55;
}

.badge.is-failure {
    background: rgb(180 72 44 / 12%);
    color: #b4482c;
}

.badge.is-running {
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
}

/* 视角切换：分段按钮 */
.view-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 2px;
}

.view-hint {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.segmented {
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
}

.segmented button {
    padding: 4px 14px;
    white-space: nowrap;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--app-muted);
    font-size: 12px;
    cursor: pointer;
    transition: background 140ms ease, color 140ms ease;
}

.segmented button.is-active {
    background: var(--app-surface);
    color: var(--app-ink);
    box-shadow: 0 1px 2px rgb(20 26 29 / 10%);
}

.view-hint {
    color: var(--app-faint);
    font-size: 11.5px;
}

/* 任务队列：一行一个任务，日志按需打开 */
.task-list {
    margin: 0;
    padding: 0;
    list-style: none;
}

/* 分页条：靠右，和列表同宽，不抢主体视觉 */
.pager {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    padding: 10px 16px 12px;
    border-top: 1px solid var(--app-line);
}

.pager-total {
    margin-right: auto;
    color: var(--app-faint);
    font-size: 11.5px;
}

.pager-index {
    min-width: 48px;
    color: var(--app-muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: center;
}

.task-row {
    display: grid;
    grid-template-columns: 16px 96px 64px 132px minmax(100px, 1fr) 132px 84px 150px;
    align-items: center;
    gap: 10px;
    padding: 10px 18px;
    border-bottom: 1px solid var(--app-line);
    font-size: 12px;
}

.task-row:last-child {
    border-bottom: 0;
}

.task-item {
    border-bottom: 1px solid var(--app-line);
}

.task-item:last-child {
    border-bottom: 0;
}

.task-caret {
    color: var(--app-faint);
    font-size: 12px;
    transition: transform 160ms ease;
}

.task-caret.is-open {
    transform: rotate(90deg);
    color: var(--app-gold);
}

.task-row {
    cursor: pointer;
}

.task-row.is-open {
    background: var(--app-gold-wash);
}

/* 展开的片级结果：缩进到箭头后面，和上面一行对齐 */
.task-detail {
    padding: 0 18px 12px 34px;
}

.task-detail-empty {
    margin: 0;
    padding: 8px 0;
    color: var(--app-faint);
    font-size: 11.5px;
}

.integrity-group {
    margin: 8px 0;
}

.integrity-group h3 {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--app-text);
}

.integrity-group ul {
    margin: 0;
    padding: 0;
    list-style: none;
}

.integrity-group li {
    display: flex;
    gap: 10px;
    align-items: baseline;
    padding: 4px 0;
    font-size: 11.5px;
    border-bottom: 1px solid var(--app-line);
}

.integrity-path {
    color: var(--app-faint);
    word-break: break-all;
}

.records-table.is-compact {
    font-size: 11.5px;
}

.records-table.is-compact th {
    padding: 5px 10px;
    border-bottom: 1px solid var(--app-line);
    background: transparent;
}

.records-table.is-compact td {
    padding: 6px 10px;
}

.records-table.is-compact .col-time {
    width: 108px;
}

.task-kind {
    color: var(--app-ink);
    font-weight: 500;
}

.task-stage {
    overflow: hidden;
    color: var(--app-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.task-progress-cell {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.task-bar {
    position: relative;
    flex: 0 1 220px;
    height: 4px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--app-line);
}

.task-bar i {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: inherit;
    background: var(--app-gold);
}

.task-progress {
    color: var(--app-faint);
    font-family: var(--font-mono);
    font-size: 11px;
    font-style: normal;
}

.task-stat {
    overflow: hidden;
    color: var(--app-faint);
    font-size: 11px;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.task-time {
    color: var(--app-faint);
    font-size: 11px;
    text-align: right;
    white-space: nowrap;
}

/*
 * 操作区右对齐：「日志」永远是最后一个，所以它在每一行的 x 都固定。
 * 用 grid 分槽反而会因内容宽度溢出把最后一列顶偏（踩过：带「跳过名单」的行日志左移 42px）。
 */
.task-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
}

.action-slot {
    display: flex;
    justify-content: flex-end;
}

.log-error {
    margin: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgb(180 72 44 / 10%);
    color: #b4482c;
    font-size: 12px;
    line-height: 1.6;
}

/* 记录详情 / 日志 */
.record-detail {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.record-meta {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr);
    gap: 6px 10px;
    margin: 0;
    font-size: 12px;
}

.record-meta dt {
    color: var(--app-faint);
}

.record-meta dd {
    margin: 0;
    color: var(--app-ink);
}

.record-folder {
    overflow: hidden;
    color: var(--app-muted) !important;
    font-size: 11.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.log-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 420px;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
}

.log-list li {
    display: grid;
    grid-template-columns: 64px minmax(0, 1fr);
    gap: 8px;
    padding: 4px 6px;
    border-radius: 6px;
    font-size: 11.5px;
}

.log-list li.is-warn {
    background: rgb(214 168 90 / 10%);
}

.log-list li.is-error {
    background: rgb(180 72 44 / 10%);
    color: #b4482c;
}

.log-at {
    color: var(--app-faint);
    font-family: var(--font-mono);
    font-size: 11px;
}

.log-text b {
    margin-right: 6px;
    color: var(--app-ink-soft);
    font-weight: 600;
}

/* 跳过的演员名单 */
.skipped-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.skipped-lead {
    margin: 0;
    color: var(--app-muted);
    font-size: 12px;
    line-height: 1.7;
}

.skipped-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 380px;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
}

.skipped-list li {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 6px 8px;
    border-radius: 8px;
    background: var(--app-surface-soft);
}

.skipped-name {
    flex: none;
    color: var(--app-gold-ink);
    font-size: 12.5px;
    text-decoration: none;
}

.skipped-name:hover {
    text-decoration: underline;
}

.skipped-reason {
    min-width: 0;
    overflow: hidden;
    color: var(--app-faint);
    font-size: 11.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

@media (max-width: 1080px) {
    /* 中屏：先舍「阶段/时间」，保类型、状态、统计与操作 */
    .task-row {
        grid-template-columns: 16px minmax(0, 1fr) 62px 128px 156px;
    }

    .task-stage,
    .task-time {
        display: none;
    }
}

@media (max-width: 860px) {
    .task-metrics {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .task-actions-panel {
        padding: 12px 14px;
    }

    .task-actions-group {
        flex: 1 1 100%;
    }

    /* 手机上这段说明占五行太长：压到两行，重要的话交给切换条下面的提示 */
    .page-subtitle {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
    }

    .view-bar {
        flex-direction: column;
        align-items: flex-start;
        gap: 6px;
    }

    .segmented {
        width: 100%;
    }

    .segmented button {
        flex: 1;
    }

    .view-hint {
        width: 100%;
        white-space: normal;
    }

    /* 手机：两行结构，操作固定在第二行右侧，不再各自换行 */
    .task-row {
        grid-template-columns: 14px minmax(0, 1fr) auto;
        grid-template-areas:
            'caret kind badge'
            'caret prog actions';
        row-gap: 8px;
        padding: 12px 14px;
    }

    .task-caret {
        grid-area: caret;
        align-self: center;
    }

    .task-kind {
        grid-area: kind;
        align-self: center;
    }

    .task-row .badge {
        grid-area: badge;
        justify-self: end;
        align-self: center;
    }

    .task-progress-cell {
        grid-area: prog;
    }

    .task-actions {
        grid-area: actions;
        justify-self: end;
        align-self: center;
    }

    .task-stat,
    .task-stage,
    .task-time {
        display: none;
    }

    .task-detail {
        padding: 0 14px 12px 24px;
    }

    /* 窄屏放不下标题列：只剩一个字的宽度，不如收起来，点行看弹窗里的完整标题 */
    .records-table .col-title {
        display: none;
    }

    .records-table.is-compact .col-logs {
        display: none;
    }

    /* 手机：标题与关闭同一行，模式和时长放到第二行 */
    .session-item {
        grid-template-columns: 8px minmax(0, 1fr) 56px;
        grid-template-areas:
            'dot title close'
            'dot mode time';
        row-gap: 6px;
        padding: 11px 14px;
    }

    .session-dot {
        grid-area: dot;
        align-self: center;
    }

    .session-title {
        grid-area: title;
    }

    .session-mode {
        grid-area: mode;
    }

    .session-time {
        grid-area: time;
    }

    /* 窄屏放不下时长 + 流量，只留时长 */
    .session-time em {
        display: none;
    }

    .session-close {
        grid-area: close;
        justify-self: end;
    }
}

</style>
