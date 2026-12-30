/** 读取刮削日志：支持按任务过滤，默认返回最近 200 条。 */
import { listScrapeLogs } from '../../service/scrapeLog.ts'

export default defineEventHandler((event) => {
    const { taskId, level, limit } = getQuery(event)
    const list = listScrapeLogs({
        taskId: typeof taskId === 'string' && taskId ? taskId : undefined,
        level: typeof level === 'string' && level ? level : undefined,
        limit: Number(limit) || 200
    })
    return { list }
})
