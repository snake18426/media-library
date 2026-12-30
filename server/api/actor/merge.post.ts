/** 合并两位演员：把 sourceIds 里的档案并进 targetId（名字、别名、资料补空），然后删除它们。 */
import { getActorById, mergeActorInto } from '../../db/actors.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const targetId = Number(body.targetId) || 0
    const sourceIds = Array.isArray(body.sourceIds) ? body.sourceIds.map(Number).filter(Boolean) : []

    const target = getActorById(targetId)
    if (!target) {
        setResponseStatus(event, 404)
        return useErrorRes('目标演员不存在')
    }
    if (!sourceIds.length) {
        setResponseStatus(event, 400)
        return useErrorRes('没有要合并的演员')
    }

    let merged = target
    for (const sourceId of sourceIds) {
        const next = await mergeActorInto(targetId, sourceId)
        if (next) merged = next
    }
    return { actor: merged, mergedCount: sourceIds.length }
})
