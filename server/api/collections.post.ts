/**
 * 片单增删改：统一走 POST（项目约定不用 PUT/DELETE）。
 * action: create | rename | delete | add-item | remove-item
 */
import { createCollection, deleteCollection, renameCollection, setCollectionItem } from '../db/collections.ts'
import { resolveItemId } from '../db/items.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const action = String(body.action || '')

    if (action === 'create') {
        const created = createCollection(String(body.name || ''))
        if (!created) {
            setResponseStatus(event, 400)
            return useErrorRes('片单名不能为空')
        }
        return { collection: created }
    }

    const id = Number(body.id) || 0
    if (!id) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少片单 id')
    }

    if (action === 'rename') {
        if (!renameCollection(id, String(body.name || ''))) {
            setResponseStatus(event, 400)
            return useErrorRes('重命名失败，名字可能重复')
        }
        return { ok: true }
    }

    if (action === 'delete') {
        deleteCollection(id)
        return { ok: true }
    }

    if (action === 'add-item' || action === 'remove-item') {
        const rawRef = String(body.itemId || '')
        const itemId = resolveItemId(rawRef) || rawRef
        if (!itemId) {
            setResponseStatus(event, 400)
            return useErrorRes('缺少影片 id')
        }
        setCollectionItem(id, itemId, action === 'add-item')
        return { ok: true }
    }

    setResponseStatus(event, 400)
    return useErrorRes('未知操作')
})
