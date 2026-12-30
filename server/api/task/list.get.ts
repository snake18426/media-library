/** 返回最近的任务记录（最多 100 条）。 */
import { listTasks } from '../../service/taskQueue.ts'

export default defineEventHandler(() => ({ list: listTasks() }))
