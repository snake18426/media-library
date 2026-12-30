/** 新建影片库。目录必填，名称唯一。 */
import { createLibrary, LibraryError } from '../../db/libraries.ts'

export default defineEventHandler(async (event) => {
    try {
        const body = (await readBody(event)) || {}
        const library = createLibrary({
            name: body.name,
            folder: body.folder,
            displayMode: body.displayMode,
            defaultSort: body.defaultSort,
            defaultOrder: body.defaultOrder
        })
        return { library, msg: '影片库已创建' }
    } catch (err) {
        setResponseStatus(event, 400)
        return useErrorRes(err instanceof LibraryError ? err.message : '创建影片库失败')
    }
})
