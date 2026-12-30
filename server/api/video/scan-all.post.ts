/** 扫所有媒体库：一个任务串起来跑（和定时扫描走同一个执行器）。 */
import { listLibraries } from '../../db/libraries.ts'
import { createTask } from '../../service/taskQueue.ts'

export default defineEventHandler((event) => {
    const libraryIds = listLibraries().map((library) => library.id)
    if (!libraryIds.length) {
        setResponseStatus(event, 400)
        return useErrorRes('还没有媒体库，先在系统设置里添加一个目录')
    }
    const result = createTask('scan', { mode: 'all', libraryIds })
    if (result.error) {
        setResponseStatus(event, 409)
        return useErrorRes(result.msg || '扫描任务创建失败')
    }
    return { msg: '扫描任务已创建', taskId: result.taskId }
})
