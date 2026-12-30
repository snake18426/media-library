/**
 * 应用（或放弃）挂起的补全结果。
 * 抓取与写库拆成两步：有歧义时先让用户看一眼，确认了才落盘。
 */
import { applyEnrich } from '../../../service/actor/enrich.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    try {
        const result = await applyEnrich({
            apply: body.apply !== false,
            includeAvatar: body.includeAvatar !== false
        })
        return result
    } catch (err) {
        setResponseStatus(event, 400)
        return useErrorRes(err instanceof Error ? err.message : '没有待确认的结果')
    }
})
