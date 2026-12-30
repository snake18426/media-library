/** 修改影片库：名称 / 目录 / 类型 / 排序。统一用 POST，避免前端到处区分 PATCH。 */
import { LibraryError, updateLibrary } from '../../db/libraries.ts'

export default defineEventHandler(async (event) => {
    try {
        const body = (await readBody(event)) || {}
        const id = Number(body.id ?? body.libraryId)
        if (!Number.isFinite(id)) {
            setResponseStatus(event, 400)
            return useErrorRes('影片库 ID 无效')
        }
        const library = updateLibrary(id, body)
        return { library, msg: '影片库已更新' }
    } catch (err) {
        setResponseStatus(event, 400)
        return useErrorRes(err instanceof LibraryError ? err.message : '更新影片库失败')
    }
})
