/** 删除影片图片：封面或背景图。只动这一个文件，视频与另一张图不受影响。 */
import { findMovieByRef } from '../../libs/findMovie.ts'
import { deleteMovieImage, type MovieImageKind } from '../../service/scrape/movieImage.ts'

export default defineEventHandler(async (event) => {
    try {
        const body = ((await readBody(event)) || {}) as { key?: string; kind?: string }
        const key = String(body.key || '')
        const kind: MovieImageKind = body.kind === 'poster' ? 'poster' : 'fanart'
        if (!key) return useErrorRes('缺少影片标识')

        const movie = findMovieByRef(key)
        if (!movie) return useErrorRes('影片不存在')

        const removed = await deleteMovieImage(movie, kind)
        const label = kind === 'poster' ? '封面' : '背景图'
        return useOkRes(removed ? `${label}已删除` : `本来就没有${label}文件`)
    } catch (err) {
        console.error(err)
        return useErrorRes('删除失败，检查影片目录是否可写')
    }
})
