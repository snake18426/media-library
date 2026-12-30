/** 重新生成海报接口：按类型与 ID 找到影片并执行裁剪。 */
import { globalState } from '../../libs/globalState.ts'
import { cropPoster } from '../../service/scrape/5.cropPoster.ts'

export default defineEventHandler(async (event) => {
    try {
        const { type, key } = getQuery(event)
        let allMovies
        if (type === 'uncensored') {
            allMovies = globalState.movies.filter((m) => m.uncensored)
        } else {
            allMovies = globalState.movies.filter((m) => !m.uncensored)
        }
        const movieInfo = allMovies.find((_) => _.id === key)
        if (!movieInfo) {
            return useErrorRes('未找到该影片！')
        }
        await cropPoster(movieInfo)
        return useOkRes('裁剪海报图 成功！')
    } catch {
        return useErrorRes('裁剪海报图 出错！')
    }
})
