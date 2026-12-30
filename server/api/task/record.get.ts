/** 单条刮削记录的明细：该片的日志 + 影片信息。任务页点表格行时打开。 */
import { getDb } from '../../db/index.ts'
import { toRuntimePath } from '../../db/pathStore.ts'
import { listScrapeLogs } from '../../service/scrapeLog.ts'

export default defineEventHandler((event) => {
    const query = getQuery(event)
    const taskId = typeof query.taskId === 'string' ? query.taskId : ''
    const code = typeof query.code === 'string' ? query.code : ''
    if (!taskId || !code) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少任务或番号')
    }

    const logs = listScrapeLogs({ taskId, code, limit: 400 })
    const item = getDb()
        .prepare(
            `SELECT i.id, i.code, i.title, i.folder, l.folder AS library_folder, i.has_poster, i.has_fanart
             FROM items i
             LEFT JOIN libraries l ON l.id = i.library_id
             WHERE i.code = ?
             ORDER BY i.updated_at DESC
             LIMIT 1`
        )
        .get(code) as
        | { id: string; code: string; title: string; folder: string; library_folder: string | null; has_poster: number; has_fanart: number }
        | undefined

    return {
        taskId,
        code,
        title: item?.title || '',
        itemId: item?.id || '',
        folder: item ? toRuntimePath(item.folder, item.library_folder || '') : '',
        hasPoster: Boolean(item?.has_poster),
        hasFanart: Boolean(item?.has_fanart),
        logs
    }
})
