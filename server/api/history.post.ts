/**
 * 观看历史删除：统一走 POST（项目约定不用 PUT/DELETE）。
 * action: remove（删单部，itemId 必填） | clear（清空全部）
 */
import { clearPlayStates, deletePlayState } from '../db/playState.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const action = String(body.action || '')

    if (action === 'clear') {
        const removed = clearPlayStates()
        return { ok: true, removed }
    }

    if (action === 'remove') {
        const itemId = String(body.itemId || '')
        if (!itemId) {
            setResponseStatus(event, 400)
            return useErrorRes('缺少影片 id')
        }
        const removed = deletePlayState(itemId)
        return { ok: true, removed }
    }

    setResponseStatus(event, 400)
    return useErrorRes('未知的 action')
})
