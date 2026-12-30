/** 检测背景图中的人脸，返回相对坐标供前端叠加选择。 */
import { findMovieByRef } from '../../libs/findMovie.ts'
import { resolveItemImage } from '../../libs/itemImage.ts'
import { detectFanartFaces } from '../../service/scrape/5.cropPoster.ts'

export default defineEventHandler(async (event) => {
    const { id } = getQuery(event)
    if (typeof id !== 'string' || !id) return useErrorRes('缺少影片 id')

    const movie = findMovieByRef(id)
    if (!movie) return useErrorRes('影片不存在，请重新扫描')
    if (!resolveItemImage(movie, 'fanart')) return useErrorRes('背景图不存在')

    try {
        const result = await detectFanartFaces(movie)
        return { ...result }
    } catch (err) {
        return useErrorRes(err instanceof Error ? err.message : '人脸检测失败')
    }
})
