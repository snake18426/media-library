/** 取消排队中的任务。 */
import { cancelTask } from '../../service/taskQueue.ts'

export default defineEventHandler(async (event) => {
    const { id } = (await readBody(event)) || {}
    const result = cancelTask(String(id || ''))
    if (result.error) {
        setResponseStatus(event, 400)
    }
    return result
})
