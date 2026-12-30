/** 修改待整理视频的番号。 */
import { globalState, workStatus } from '../../libs/globalState.ts'
import { upsertItem } from '../../db/items.ts'

export default defineEventHandler(async (event) => {
    try {
        const { code, id } = await readBody(event)
        if (!code || !id) {
            return useErrorRes('无效参数！')
        }
        if (globalState.currentStatus !== workStatus.idle) {
            return useErrorRes('正在扫描或刮削中，请稍候...')
        }
        if (!globalState.movies.length) {
            return useErrorRes('没有可刮削的视频文件，请先扫描！')
        }
        const movieInfo = globalState.movies.find((_) => _.id === id)
        if (movieInfo) {
            movieInfo.code = code
            upsertItem(movieInfo)
            return useOkRes('修改识别号成功！')
        }
        return useErrorRes('影片不存在！')
    } catch {
        return useErrorRes('修改识别号出错！')
    }
})
