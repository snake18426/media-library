/** 影片附加图片：剧照列表 + 女优（带头像）。详情页用它渲染图集与演员区。 */
import { findMovieByRef } from '../../libs/findMovie.ts'
import { findActorAvatarById, listGalleryFiles } from '../../service/scrape/8.extras.ts'
import { getDb } from '../../db/index.ts'
import { loadItemActors } from '../../db/itemActors.ts'

export default defineEventHandler(async (event) => {
    const key = String(getQuery(event).key || '')
    if (!key) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少影片 id')
    }
    const movie = findMovieByRef(key)
    if (!movie) {
        setResponseStatus(event, 404)
        return useErrorRes('影片不存在，可能已被重新扫描')
    }

    const files = movie.folder ? await listGalleryFiles(movie) : []
    // v 带文件名：删图后序号前移，URL 仍会因 v 不同而失效，浏览器不会拿旧缓存显示已删的图
    const gallery = files.map((name, index) => `/api/image/extra?key=${encodeURIComponent(movie.id)}&i=${index}&w=720&v=${encodeURIComponent(name)}`)

    /*
     * 演员直接读关联表：name = 这部片对她的署名（NFO 里的写法），
     * id = 主档 id（点名字跳主名页），canonical = 主名。
     * 不再拿名字去建别名索引、再反查一次档案。
     */
    const actors = loadItemActors(getDb(), movie.id).map((row) => ({
        name: row.creditName,
        id: row.actorId,
        canonical: row.name,
        favorite: row.favorite,
        // 头像存在才给地址，前端据此决定显示图片还是首字母
        avatar: findActorAvatarById(row.actorId, row.name) ? `/api/image/actor?sm=1&id=${row.actorId}&name=${encodeURIComponent(row.name)}` : ''
    }))

    return { gallery, actors }
})
