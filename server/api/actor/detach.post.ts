/**
 * 把一部影片从某位演员名下拆出来，落到另一位演员档案上。
 *
 * 扫描时同名（含别名）会自动归到「有资料 / id 最小」的那位，
 * 遇到归错的情况就在这里拆开 —— 但**必须换一个名字**：
 * 名字还是同一个的话，下次按名字同步又会被归回去，等于白拆。
 * 所以这里会同时改掉这部影片演员列表里的名字，之后按名字解析自然指向新档案。
 */
import { createActor, getActor, getActorById } from '../../db/actors.ts'
import { getDb } from '../../db/index.ts'
import { actorNameKey, syncItemActors } from '../../db/itemActors.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const itemId = String(body.itemId || '').trim()
    const actorId = Number(body.actorId) || 0
    if (!itemId || !actorId) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少影片或演员')
    }

    const actor = getActorById(actorId)
    if (!actor) {
        setResponseStatus(event, 404)
        return useErrorRes('演员不存在')
    }

    const db = getDb()
    const item = db.prepare('SELECT id, actors FROM items WHERE id = ? LIMIT 1').get(itemId) as unknown as { id: string; actors: string } | undefined
    if (!item) {
        setResponseStatus(event, 404)
        return useErrorRes('影片不存在')
    }

    const names = ((): string[] => {
        try {
            const parsed = JSON.parse(item.actors || '[]')
            return Array.isArray(parsed) ? parsed.map(String) : []
        } catch {
            return []
        }
    })()
    if (!names.length) {
        setResponseStatus(event, 400)
        return useErrorRes('这部影片没有演员记录')
    }

    /*
     * 找到影片里指向这位演员的那个名字写法。
     * 名字就是关联的键，必须用它去钉住 —— 换名字等于换关联。
     */
    const linked = db
        .prepare(
            `SELECT ia.actor_id AS actor_id FROM item_actors ia WHERE ia.item_id = ? AND ia.actor_id = ? LIMIT 1`
        )
        .get(itemId, actorId) as unknown as { actor_id: number } | undefined
    if (!linked) {
        setResponseStatus(event, 400)
        return useErrorRes('这部影片目前没有关联到这位演员')
    }

    // 影片里可能写了多个名字都指向这位演员（主名 + 别名），优先取与演员名一致的那个
    const wantedKey = actor.name.trim().toLowerCase()
    const originalName = names.find((name) => name.trim().toLowerCase() === wantedKey) || names[0]

    const newName = String(body.name || '').trim()
    if (!newName) {
        setResponseStatus(event, 400)
        return useErrorRes('请填一个和现在不同的名字')
    }
    /*
     * 新名字既不能等于影片当前的写法，也不能等于这位演员自己的名字：
     * 两种都会在下次同步时被归回原演员（同名 / 别名都会连过去）。
     */
    const newKey = actorNameKey(newName)
    if (newKey === actorNameKey(originalName) || newKey === actorNameKey(actor.name)) {
        setResponseStatus(event, 400)
        return useErrorRes('名字和这位演员重复了，下次按名字同步会又归到一起；请换一个名字（例如加个备注后缀）')
    }

    /*
     * 目标档案：
     * - 名字是库里已有的另一位 → 直接挂过去（相当于「连错人了，改挂给某某」）；
     * - 否则新建一条（名字不同，自动合并不会碰它）。
     */
    const existing = getActor(newName)
    const reuse = Boolean(existing && existing.id !== actor.id)
    const created = reuse ? (existing as NonNullable<typeof existing>) : createActor(newName)

    // 把这部影片演员列表里的旧名字换成新名字：之后按名字解析自然指向新档案
    const nextNames = names.map((value) => (actorNameKey(value) === actorNameKey(originalName) ? newName : value))
    db.prepare('UPDATE items SET actors = ? WHERE id = ?').run(JSON.stringify(nextNames), itemId)
    syncItemActors(db, [{ id: itemId, actors: nextNames }])

    const fresh = getActorById(created.id)
    return {
        actorId: created.id,
        name: fresh?.name || newName,
        itemId,
        previousName: originalName,
        reused: reuse,
        from: { id: actor.id, name: actor.name }
    }
})
