/** 按 ID 查询单个任务。 */
import { queryTask } from '../../service/taskQueue.ts'

export default defineEventHandler((event) => {
    const { id } = getRouterParam(event, 'id') ? { id: getRouterParam(event, 'id') } : getQuery(event)
    const task = queryTask(String(id || ''))
    if (!task) {
        setResponseStatus(event, 404)
        return { error: true, msg: '任务不存在' }
    }
    return task
})
