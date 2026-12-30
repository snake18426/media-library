/** 任务记录持久化：入队 / 进度 / 结果 / 重试都落这一张表，重启后可按 type+params 重建执行器。 */
import { getDb } from './index.ts'

interface TaskRow {
    id: string
    type: string
    params: string
    status: string
    stage: string
    progress: number
    retry_count: number
    error: string | null
    stats: string | null
    created_at: number
    started_at: number | null
    finished_at: number | null
}

/** 只保留最近 N 条，避免任务表无限增长 */
export const MAX_TASKS = 100

const parseJson = <T>(value: string | null, fallback: T): T => {
    if (!value) return fallback
    try {
        return JSON.parse(value) as T
    } catch {
        return fallback
    }
}

const rowToTask = (row: TaskRow): TaskRecord => ({
    id: row.id,
    type: (row.type === 'scrape' ? 'scrape' : row.type === 'actor' ? 'actor' : 'scan') as TaskRecord['type'],
    params: parseJson<Record<string, unknown>>(row.params, {}),
    status: row.status as TaskRecord['status'],
    stage: row.stage,
    progress: row.progress,
    retryCount: row.retry_count,
    error: row.error ?? null,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    stats: row.stats ? parseJson<TaskRecord['stats'] & object>(row.stats, { total: 0, success: 0, failure: 0 }) : undefined
})

/** 全部任务（按创建时间正序，和内存列表顺序一致） */
export function loadTasks(): TaskRecord[] {
    const rows = getDb().prepare('SELECT * FROM tasks ORDER BY created_at, rowid').all() as unknown as TaskRow[]
    return rows.map(rowToTask)
}

/** 写入 / 更新单条任务 */
export function saveTask(task: TaskRecord): void {
    getDb()
        .prepare(
            `INSERT INTO tasks (id, type, params, status, stage, progress, retry_count, error, stats, created_at, started_at, finished_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
                status = excluded.status, stage = excluded.stage, progress = excluded.progress,
                retry_count = excluded.retry_count, error = excluded.error, stats = excluded.stats,
                started_at = excluded.started_at, finished_at = excluded.finished_at`
        )
        .run(
            task.id,
            task.type,
            JSON.stringify(task.params ?? {}),
            task.status,
            task.stage ?? '',
            Math.round(task.progress ?? 0),
            task.retryCount ?? 0,
            task.error ?? null,
            task.stats ? JSON.stringify(task.stats) : null,
            task.createdAt,
            task.startedAt ?? null,
            task.finishedAt ?? null
        )
}

/** 淘汰超出上限的旧任务 */
export function pruneTasks(): void {
    getDb().prepare('DELETE FROM tasks WHERE id IN (SELECT id FROM tasks ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)').run(MAX_TASKS)
}

/** 清空（测试用） */
export function clearTasks(): void {
    getDb().prepare('DELETE FROM tasks').run()
}
