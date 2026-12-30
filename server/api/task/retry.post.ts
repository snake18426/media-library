/** 重新排队失败 / 已取消的任务。 */
import { retryTask } from '../../service/taskQueue.ts'

export default defineEventHandler(async (event) => {
    const { id } = (await readBody(event)) || {}
    const result = retryTask(String(id || ''))
    if (result.error) {
        setResponseStatus(event, 400)
    }
    return result
})
