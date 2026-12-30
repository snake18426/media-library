/**
 * 启动演员补全（异步）。
 * 抓取要串起搜索页 → 详情页 → 头像下载，同步等待体验太差，
 * 所以这里只负责启动，进度用 GET /api/actor/enrich 轮询（与重新刮削的进度条一致）。
 */
import { startEnrich } from '../../service/actor/enrich.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const id = Number(body.id) || 0
    if (!id) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少演员 id')
    }

    const result = startEnrich(id)
    if (!result.started) {
        setResponseStatus(event, result.msg === '演员不存在' ? 404 : 409)
        return useErrorRes(result.msg || '没能启动补全')
    }
    return { started: true, state: result.state }
})
