/** 删除影片库：库内条目及关联数据一并清理，磁盘媒体文件不动。统一用 POST，id 放 body。 */
import { deleteLibrary } from '../../db/libraries.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const id = Number(body.id ?? body.libraryId)
    if (!Number.isFinite(id)) {
        setResponseStatus(event, 400)
        return useErrorRes('影片库 ID 无效')
    }
    const removed = deleteLibrary(id)
    if (!removed) {
        setResponseStatus(event, 404)
        return useErrorRes('影片库不存在')
    }
    return { msg: '影片库已删除' }
})
