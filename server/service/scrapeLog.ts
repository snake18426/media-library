/** 刮削过程日志：直接落 SQLite，设置页按任务 / 级别查询历史。 */
import fs from 'fs'
import path from 'path'
import { dataDir, getDb, withTransaction } from '../db/index.ts'

export type ScrapeLogLevel = 'info' | 'warn' | 'error'

export interface ScrapeLogEntry {
    /** 唯一 id，前端列表 key */
    id: string
    /** 所属任务 id；手动触发等场景可能为空 */
    taskId: string
    /** 影片番号 */
    code: string
    level: ScrapeLogLevel
    /** 阶段名：采集资料 / 写入 NFO / 准备背景图 / 生成封面 / 移动文件 / 完成 */
    stage: string
    message: string
    /** 时间戳（毫秒） */
    at: number
}

/** 保留条数上限，超出后丢弃最旧的记录 */
const MAX_ENTRIES = 3000
/** 每写 N 条裁剪一次，避免每条日志都跑一遍删除子查询 */
const TRIM_EVERY = 80

let insertCount = 0

interface ScrapeLogRow {
    id: string
    task_id: string
    code: string
    level: string
    stage: string
    message: string
    at: number
}

const toEntry = (row: ScrapeLogRow): ScrapeLogEntry => ({
    id: row.id,
    taskId: row.task_id,
    code: row.code,
    level: row.level === 'warn' || row.level === 'error' ? row.level : 'info',
    stage: row.stage,
    message: row.message,
    at: row.at
})

/** 超出上限时按时间淘汰最旧记录 */
function trim(): void {
    getDb().prepare('DELETE FROM scrape_logs WHERE id IN (SELECT id FROM scrape_logs ORDER BY at DESC, id DESC LIMIT -1 OFFSET ?)').run(MAX_ENTRIES)
}

/** 追加一条刮削日志 */
export function appendScrapeLog(entry: Omit<ScrapeLogEntry, 'id' | 'at'> & { at?: number }): void {
    try {
        const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
        getDb()
            .prepare('INSERT OR REPLACE INTO scrape_logs (id, task_id, code, level, stage, message, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(id, entry.taskId || '', entry.code || '', entry.level, entry.stage || '', entry.message || '', entry.at ?? Date.now())
        if (++insertCount % TRIM_EVERY === 0) trim()
    } catch (err) {
        // 日志写失败不能拖垮刮削主流程
        console.warn('写入刮削日志失败：', err instanceof Error ? err.message : err)
    }
}

/** 读取日志：按任务 / 级别过滤，返回最近 limit 条（时间正序） */
export function listScrapeLogs(options: { taskId?: string; code?: string; level?: string; limit?: number } = {}): ScrapeLogEntry[] {
    const { taskId, code, level, limit = 200 } = options
    const where: string[] = []
    const params: string[] = []
    if (taskId) {
        where.push('task_id = ?')
        params.push(taskId)
    }
    if (code) {
        where.push('code = ?')
        params.push(code)
    }
    if (level) {
        where.push('level = ?')
        params.push(level)
    }
    const size = Math.max(1, Math.min(Math.floor(limit) || 200, MAX_ENTRIES))
    const sql = `SELECT * FROM scrape_logs ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY at DESC, id DESC LIMIT ?`
    const rows = getDb()
        .prepare(sql)
        .all(...params, size) as unknown as ScrapeLogRow[]
    return rows.map(toEntry).reverse()
}

/** 清空日志 */
export function clearScrapeLogs(): void {
    getDb().prepare('DELETE FROM scrape_logs').run()
}

/** 旧版 JSON 日志一次性导入：成功后把原文件改名，避免重复导入 */
export function importLegacyScrapeLogs(): void {
    const db = getDb()
    const imported = db.prepare('SELECT value FROM meta WHERE key = ?').get('scrape_logs_imported') as { value: string } | undefined
    if (imported) return

    const filePath = path.join(dataDir, 'scrape-logs.json')
    let rows: ScrapeLogEntry[] = []
    if (fs.existsSync(filePath)) {
        try {
            const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'))
            if (Array.isArray(raw)) rows = raw as ScrapeLogEntry[]
        } catch {
            // 坏文件直接跳过，不影响启动
        }
    }

    if (rows.length) {
        const insert = db.prepare('INSERT OR REPLACE INTO scrape_logs (id, task_id, code, level, stage, message, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        withTransaction(db, () => {
            for (const row of rows) {
                insert.run(
                    String(row.id || `${row.at || Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
                    String(row.taskId || ''),
                    String(row.code || ''),
                    row.level === 'warn' || row.level === 'error' ? row.level : 'info',
                    String(row.stage || ''),
                    String(row.message || ''),
                    Number(row.at) || Date.now()
                )
            }
        })
        trim()
        console.log(`[db] 已导入 ${rows.length} 条历史刮削日志`)
    }

    try {
        if (fs.existsSync(filePath)) fs.renameSync(filePath, `${filePath}.imported`)
    } catch {
        // 改名失败不影响：meta 标记已写，下次不会重复导入
    }
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('scrape_logs_imported', '1')
}
