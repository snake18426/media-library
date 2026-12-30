/** 重新抓取影片资料接口：按 ID 调用采集流水线并返回最新元数据。 */
import { globalState } from '../../libs/globalState.ts'
import { fetchMovieInfo } from '../../service/scrape/1.fetchMetadata.ts'

export default defineEventHandler(async (event) => {
    try {
        const { key } = getQuery(event)
        const movieInfo = globalState.movies.find((item) => item.id === key)
        if (!movieInfo) return useErrorRes('影片不存在！')
        const newMovieInfo = { ...movieInfo }
        await fetchMovieInfo(newMovieInfo, 'multi', 'multi')
        return {
            info: newMovieInfo
        }
    } catch {
        return useErrorRes('获取影片信息 出错！')
    }
})
