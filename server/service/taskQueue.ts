/** 单 worker 任务队列：持久化到 SQLite、重启后可重试、支持取消。 */
import { globalState, workStatus } from '../libs/globalState.ts'
import { wsMessages, sendToClients } from '../libs/sendToClients.ts'
import { loadTasks, MAX_TASKS, pruneTasks, saveTask } from '../db/tasks.ts'
import { resolveExecutor, type TaskExecutor } from './jobs/index.ts'
import { logTask, setCurrentTaskId } from './taskContext.ts'

/** 从数据库恢复任务：执行中的任务标记为失败，参数完整时可直接重试 */
export function restoreTasks(): void {
    const restored = loadTasks().map((task) =>
        ['queued', 'running'].includes(task.status)
            ? { ...task, status: 'failure' as const, stage: 'failure', error: '服务重启导致中断，可重试', finishedAt: Date.now() }
            : task
    )
    globalState.tasks = restored
    for (const task of restored) saveTask(task)
}

export const generateTaskId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/**
 * 创建任务并入队。执行器由 type + params 重建，因此重启后仍能重试。
 * @param type 任务类型
 * @param params 参数快照（必须能被 resolveExecutor 还原成执行器）
 */
export function createTask(type: TaskRecord['type'], params: Record<string, unknown>): { error?: boolean; msg?: string; taskId?: string } {
    if (globalState.currentStatus !== workStatus.idle) {
        return { error: true, msg: '有任务正在执行，请稍候' }
    }
    const executor = resolveExecutor(type, params)
    if (!executor) return { error: true, msg: '任务参数不完整' }

    const task: TaskRecord = {
        id: generateTaskId(),
        type,
        params,
        status: 'queued',
        stage: '等待执行',
        progress: 0,
        retryCount: 0,
        error: null,
        createdAt: Date.now(),
        startedAt: null,
        finishedAt: null,
        _executor: executor
    }
    globalState.tasks.push(task)
    if (globalState.tasks.length > MAX_TASKS) globalState.tasks.splice(0, globalState.tasks.length - MAX_TASKS)
    saveTask(task)
    pruneTasks()
    queueMicrotask(() => runQueue())
    return { taskId: task.id }
}

/** 去掉内存态执行器，得到可持久化 / 可返回给前端的任务对象 */
const publicTask = (task: TaskRecord): Omit<TaskRecord, '_executor'> => {
    const clone = { ...task }
    delete clone._executor
    return clone
}

export const listTasks = () => globalState.tasks.map(publicTask)
export const queryTask = (id: string) => {
    const t = globalState.tasks.find((x) => x.id === id)
    return t ? publicTask(t) : null
}

let running = false

export async function runQueue() {
    if (running) return
    running = true
    try {
        // 单 worker：一次只取一个 queued 任务，执行完再取下一个
        while (true) {
            const task = globalState.tasks.find((t) => t.status === 'queued')
            if (!task) break
            // 重启恢复的任务只有参数，执行器要用时再重建
            task._executor = task._executor || (resolveExecutor(task.type, task.params) as TaskExecutor) || undefined
            if (!task._executor) {
                task.status = 'failure'
                task.stage = 'failure'
                task.error = '任务参数不完整，无法执行'
                task.finishedAt = Date.now()
                saveTask(task)
                continue
            }

            task.status = 'running'
            task.startedAt = Date.now()
            task.error = null
            globalState.currentStatus =
                task.type === 'scan' ? workStatus.scanning : task.type === 'actor' ? workStatus.updatingActors : workStatus.scraping
            saveTask(task)
            try {
                const updateProgress: ProgressUpdater = (stage, progress, data) => {
                    task.stage = stage
                    if (typeof progress === 'number') task.progress = progress
                    saveTask(task)
                    if (data) sendToClients(wsMessages.scraping, data)
                }
                setCurrentTaskId(task.id)
                logTask('info', '任务', `开始执行（${task.type}）`)
                await task._executor(task, updateProgress)
                if (task._cancelRequested) {
                    logTask('warn', '任务', '已按请求停止（当前这一条处理完就退出）')
                    task.status = 'cancelled'
                    task.stage = 'cancelled'
                    task.finishedAt = Date.now()
                } else {
                    task.status = 'success'
                    task.stage = 'done'
                    task.progress = 100
                    task.finishedAt = Date.now()
                    sendToClients(task.type === 'scan' ? wsMessages.scanComplete : wsMessages.scrapeComplete)
                }
            } catch (err) {
                task.status = 'failure'
                task.stage = 'failure'
                task.error = err instanceof Error ? err.message : String(err)
                task.finishedAt = Date.now()
                // 失败原因同时写进日志：任务页点「日志」第一眼就能看到，不用在行下铺红字
                logTask('error', '失败', err instanceof Error ? err.message : String(err))
                console.error(`任务 ${task.id} 失败：`, err)
                // 失败也可能已经处理完前面的影片，仍需通知前端刷新列表
                sendToClients(wsMessages.taskFailed)
            } finally {
                setCurrentTaskId('')
                delete task._cancelRequested
                globalState.currentStatus = workStatus.idle
                saveTask(task)
            }
        }
    } finally {
        running = false
    }
}

export function retryTask(id: string) {
    const task = globalState.tasks.find((t) => t.id === id)
    if (!task) return { error: true, msg: '任务不存在' }
    if (task.status === 'running' || task.status === 'queued') return { error: true, msg: '任务尚未结束' }

    const executor = resolveExecutor(task.type, task.params)
    if (!executor) return { error: true, msg: '任务参数不完整，请重新发起' }
    task._executor = executor
    task.status = 'queued'
    task.error = null
    task.retryCount += 1
    task.finishedAt = null
    saveTask(task)
    queueMicrotask(() => runQueue())
    return { taskId: task.id, msg: '已重新排队' }
}

export function cancelTask(id: string) {
    const task = globalState.tasks.find((t) => t.id === id)
    if (!task) return { error: true, msg: '任务不存在' }
    if (task.status === 'queued') {
        task.status = 'cancelled'
        task.finishedAt = Date.now()
        saveTask(task)
        return { msg: 'cancelled' }
    }
    if (task.status !== 'running') return { error: true, msg: '任务已经结束' }
    /*
     * 运行中的任务没法强杀：执行器可能正在写文件 / 下载。
     * 这里只提交「停止请求」，执行器在自己每个循环里看这个标记，
     * 处理完当前这一位再退出 —— 演员批量任务动辄几百次请求，必须能中途停。
     */
    task._cancelRequested = true
    saveTask(task)
    return { msg: 'stopping' }
}
