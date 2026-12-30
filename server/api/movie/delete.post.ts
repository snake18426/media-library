/**
 * 删除影片。
 *
 * 默认只删条目（从列表与库里移除，磁盘文件不动）；
 * body 里带 `deleteFiles: true` 时连同视频、附属文件（NFO / 海报 / 背景 / 外挂字幕）
 * 和空出来的目录一起删。
 *
 * 磁盘操作只允许落在媒体库目录内：路径对不上就整单拒绝，宁可不删也不误删。
 */
import { globalState } from '../../libs/globalState.ts'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { purgeItem } from '../../db/items.ts'
import { listLibraries } from '../../db/libraries.ts'
import { deleteMovieFiles, planMovieFileDeletion } from '../../libs/movieDeletion.ts'

export default defineEventHandler(async (event) => {
    const body = ((await readBody(event)) || {}) as { id?: string; deleteFiles?: boolean }
    const ref = String(body.id || '')
    if (!ref) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少影片 id')
    }

    // key 可能是 uid（新链接）也可能是 md5（旧链接）
    const movie = findMovieByRef(ref)
    if (!movie) {
        setResponseStatus(event, 404)
        return useErrorRes('影片不存在，可能已被删除')
    }

    const withFiles = Boolean(body.deleteFiles)
    let fileResult: ReturnType<typeof deleteMovieFiles> | null = null

    if (withFiles) {
        const roots = listLibraries()
            .map((library) => library.folder)
            .filter(Boolean)
        const plan = planMovieFileDeletion(movie, roots)
        if (plan.outside.length) {
            setResponseStatus(event, 400)
            return useErrorRes(`路径不在媒体库目录内，已取消：${plan.outside[0]}`)
        }
        fileResult = deleteMovieFiles(plan)
    }

    purgeItem(movie.id)

    // 内存里的四份列表同步摘掉，否则返回列表页还会看到这一条
    const lists = [globalState.movies]
    for (const list of lists) {
        const index = list.findIndex((item) => item.id === movie.id)
        if (index >= 0) list.splice(index, 1)
    }

    const name = movie.code || movie.title || movie.fileName || '影片'
    const parts = [withFiles ? `已删除「${name}」及 ${fileResult?.deleted ?? 0} 个文件` : `已将「${name}」从媒体库移除`]
    if (fileResult?.removedFolder) parts.push('空目录已一并删除')
    else if (fileResult?.keptFolderFiles.length) parts.push('目录里还有其它文件，未删目录')

    return { msg: parts.join('；'), ...(fileResult || {}) }
})
