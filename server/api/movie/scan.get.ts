/** 扫描媒体库接口：按 libraryId 创建后台扫描任务（库类型已废弃，旧 type 参数不再支持）。 */
import { createTask } from '../../service/taskQueue.ts'
import { getLibrary } from '../../db/libraries.ts'

export default defineEventHandler((event) => {
    const query = getQuery(event)
    const libraryId = Number(query.libraryId) || 0
    // 必须指明库：一个库现在是通用的，里面可有码无码混放，没有「按类型找库」这回事
    const library = libraryId ? getLibrary(libraryId) : null
    if (!library) {
        setResponseStatus(event, 404)
        return useErrorRes('影片库不存在，请先在系统设置里添加')
    }

    // 任务只存参数，执行器由 type + params 重建，重启后仍可重试
    const result = createTask('scan', { libraryId: library.id, folder: library.folder })
    if (result.error) {
        setResponseStatus(event, 409)
        return useErrorRes(result.msg || '扫描任务创建失败')
    }
    return { msg: '扫描任务已创建', taskId: result.taskId }
})
