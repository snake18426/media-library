/**
 * 刮削记录：把日志按「任务 + 番号」聚成一行，分页返回。
 * 任务页用它当主视图 —— 比一堆日志行有用得多，点一行再看细节。
 */
import { getDb } from '../../db/index.ts'

interface RecordRow {
    task_id: string
    code: string
    first_at: number
    last_at: number
    has_error: number
    done: number
    logs: number
}

export interface ScrapeRecord {
    taskId: string
    code: string
    title: string
    /** success = 跑到「完成」；failure = 有 error 日志；running = 既没完成也没报错 */
    status: 'success' | 'failure' | 'running'
    startedAt: number
    finishedAt: number
    logs: number
}

export default defineEventHandler((event) => {
    const query = getQuery(event)
    const pageSize = Math.max(1, Math.min(Number(query.pageSize) || Number(query.limit) || 15, 200))
    // 兼容老的 limit 用法：只传 limit 时按第一页取
    const offset = Math.max(0, Number(query.offset) || 0)
    // 传 taskId 就只看这一批的片级结果（任务行展开时用），不传就是跨任务的时间线
    const taskId = typeof query.taskId === 'string' ? query.taskId : ''
    const db = getDb()

    const rows = db
        .prepare(
            `SELECT task_id, code,
                    MIN(at) AS first_at, MAX(at) AS last_at,
                    MAX(CASE WHEN level = 'error' THEN 1 ELSE 0 END) AS has_error,
                    MAX(CASE WHEN stage = '完成' THEN 1 ELSE 0 END) AS done,
                    COUNT(*) AS logs
             FROM scrape_logs
             WHERE code <> '' ${taskId ? 'AND task_id = ?' : ''}
             GROUP BY task_id, code
             ORDER BY last_at DESC
             LIMIT ? OFFSET ?`
        )
        .all(...(taskId ? [taskId, pageSize, offset] : [pageSize, offset])) as unknown as RecordRow[]

    const total = (db
        .prepare(
            `SELECT COUNT(*) AS c FROM (SELECT 1 FROM scrape_logs WHERE code <> '' ${taskId ? 'AND task_id = ?' : ''} GROUP BY task_id, code)`
        )
        .get(...(taskId ? [taskId] : [])) as { c: number } | undefined)?.c

    // 番号 → 标题：一次查完，别每行单查
    const codes = [...new Set(rows.map((row) => row.code))]
    const titles = new Map<string, string>()
    if (codes.length) {
        const placeholders = codes.map(() => '?').join(',')
        const itemRows = db
            .prepare(`SELECT code, title FROM items WHERE code IN (${placeholders}) ORDER BY updated_at DESC`)
            .all(...codes) as unknown as { code: string; title: string }[]
        for (const row of itemRows) if (!titles.has(row.code)) titles.set(row.code, row.title || '')
    }

    const list: ScrapeRecord[] = rows.map((row) => ({
        taskId: row.task_id,
        code: row.code,
        title: titles.get(row.code) || '',
        status: row.has_error ? 'failure' : row.done ? 'success' : 'running',
        startedAt: row.first_at,
        finishedAt: row.last_at,
        logs: row.logs
    }))

    return { list, total: Number(total) || 0 }
})
