/**
 * 批量更新演员资料：入队一个 actor 任务。
 * 只补缺资料的（默认）或用全部有档案的演员；有歧义的会被跳过，留给用户事后确认。
 */
import { listActorRows, isActorRich } from '../../db/actors.ts'
import { createTask } from '../../service/taskQueue.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const mode = body.mode === 'all' ? 'all' : 'missing'
    // 不传 = 不限量，一直做到没有待补的；需要试探时可以传个小值
    const limit = body.limit ? Math.max(1, Math.min(Number(body.limit) || 0, 2000)) : 0

    // 提前算一下规模，给前端一句实话：到底会跑多少位
    const pool = listActorRows()
    const target = (mode === 'all' ? pool : pool.filter((row) => !isActorRich(row))).length
    if (!target) {
        setResponseStatus(event, 400)
        return useErrorRes(mode === 'all' ? '库里还没有演员档案' : '所有演员都已经有资料了，不需要更新')
    }

    const result = createTask('actor', { mode, limit })
    if (result.error) {
        setResponseStatus(event, 409)
        return useErrorRes(result.msg)
    }
    return { taskId: result.taskId, target: limit ? Math.min(target, limit) : target, pending: limit ? Math.max(0, target - limit) : 0, mode }
})
