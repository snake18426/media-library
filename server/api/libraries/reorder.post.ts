/** 调整媒体库顺序：body.ids 按界面上的先后顺序传，序号从 1 开始重写。 */
import { reorderLibraries } from '../../db/libraries.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : []
    if (!ids.length) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少媒体库顺序')
    }
    reorderLibraries(ids)
    return { msg: '顺序已保存', count: ids.length }
})
