/**
 * 上传 / 替换影片图片：封面（poster）或背景图（fanart）。
 *
 * 传 dataURL：前端裁剪 / 取帧 / 选文件得到的位图直接提交，服务端不再二次处理。
 * 即时生效（和剧照一样），不需要再点「保存资料」。
 */
import { findMovieByRef } from '../../libs/findMovie.ts'
import { saveMovieImage, type MovieImageKind } from '../../service/scrape/movieImage.ts'

export default defineEventHandler(async (event) => {
    try {
        const body = ((await readBody(event)) || {}) as { key?: string; kind?: string; dataUrl?: string }
        const key = String(body.key || '')
        const kind: MovieImageKind = body.kind === 'poster' ? 'poster' : 'fanart'
        if (!key) return useErrorRes('缺少影片标识')

        const movie = findMovieByRef(key)
        if (!movie) return useErrorRes('影片不存在')

        await saveMovieImage(movie, kind, String(body.dataUrl || ''))
        return useOkRes(kind === 'poster' ? '封面已更新' : '背景图已更新')
    } catch (err) {
        console.error(err)
        return useErrorRes(err instanceof Error ? err.message : '保存图片失败，检查影片目录是否可写')
    }
})
