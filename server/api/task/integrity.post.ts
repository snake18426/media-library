/**
 * 库完整性检查：入队一个 integrity 任务。
 * 只读核对条目与磁盘文件，不自动删条目、不自动入库。
 */
import { createTask } from '../../service/taskQueue.ts'

export default defineEventHandler((event) => {
    const result = createTask('integrity', {})
    if (result.error) {
        setResponseStatus(event, 409)
        return useErrorRes(result.msg || '完整性检查创建失败')
    }
    return { msg: '完整性检查已创建', taskId: result.taskId }
})
