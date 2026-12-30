/** 切换演员收藏星标：简单标记，不进自定义片单。body: { id, favorite } */
import { setActorFavorite } from '../../db/actors.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const id = Number(body.id) || 0
    const favorite = Boolean(body.favorite)
    if (!id) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少演员 id')
    }
    const actor = setActorFavorite(id, favorite)
    if (!actor) {
        setResponseStatus(event, 404)
        return useErrorRes('演员不存在')
    }
    return { id: actor.id, favorite: actor.favorite }
})
