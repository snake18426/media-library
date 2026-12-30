/** 保存影片详情接口：更新内存列表、重写 NFO，并按需覆盖背景图。 */
import { globalState } from '../../libs/globalState.ts'
import { generateNfoFile } from '../../libs/nfo.ts'
import { upsertItem } from '../../db/items.ts'
import { writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { getLibrary } from '../../db/libraries.ts'
import { relocateMovie } from '../../service/scrape/index.ts'
import { savedImageName } from '../../libs/movieLayout.ts'

export default defineEventHandler(async (event) => {
    try {
        const { info } = await readBody(event)
        if (!info || !info.id) {
            return useErrorRes('无效参数！')
        }
        const movieLibrary = globalState.movies
        const index = movieLibrary.findIndex((_) => _.id === info.id)
        if (index >= 0) {
            // 影片库[index] = { ...影片库[index], ...info }
            movieLibrary[index].title = info.title
            movieLibrary[index].releaseDate = info.releaseDate
            movieLibrary[index].plot = info.plot
            movieLibrary[index].actors = info.actors
            movieLibrary[index].genres = info.genres
            movieLibrary[index].director = info.director
            movieLibrary[index].series = info.series
            movieLibrary[index].maker = info.maker
            movieLibrary[index].studio = info.studio
            /*
             * 改了标题 / 演员 / 发行日期，目录名可能跟着变（模板里带 $title / $actor / $year）。
             * 之前这里只重写 NFO，文件留在旧目录名里，列表和磁盘对不上。
             * 重命名沿用整理时的同一套逻辑：算新目录名 → 撞名自动加序号 → 整屋搬过去 → 回写路径。
             * 设置里关掉「按模板重命名」时不搬文件，只更新 NFO。
             */
            const movie = movieLibrary[index]
            let renamed = false
            if (globalState.scrapeSettings.applyFolderRename) {
                const target = (movie.libraryId ? getLibrary(movie.libraryId)?.folder : '') || (movie.folder ? dirname(movie.folder) : '')
                if (target) {
                    const before = movie.folder
                    await relocateMovie(movie, target)
                    renamed = Boolean(before && movie.folder && before !== movie.folder)
                }
            }
            await generateNfoFile(movie)
            if (info.fanartData) {
                // 移除 Base64 数据中的数据类型前缀
                const base64Image = info.fanartData.replace(/^data:image\/\w+;base64,/, '')
                // 将 Base64 数据解码为二进制数据
                const binaryData = Buffer.from(base64Image, 'base64')
                // 将二进制数据写入文件
                // 按影片自身的布局命名：扁平是「视频名-fanart.jpg」，子目录是 fanart.jpg
                const fanartPath = join(movieLibrary[index].folder, savedImageName(movieLibrary[index], 'fanart'))
                await writeFile(fanartPath, binaryData)
                /*
                 * 写完要把标记一起改掉：列表卡片是按 hasPoster / hasFanart 决定要不要发图请求的，
                 * 只写文件不改标记，新背景图在列表里看不到（缩略图本身按 mtime 自动失效，不用管）。
                 */
                movieLibrary[index].hasFanart = true
                movieLibrary[index].hasImages = Boolean(movieLibrary[index].hasPoster)
                movieLibrary[index].organized = Boolean(movieLibrary[index].hasImages && movieLibrary[index].hasMetadata)
            }
            upsertItem(movieLibrary[index])
            if (renamed) return useOkRes('资料已更新，目录已按新名称重命名')
            if (globalState.scrapeSettings.applyFolderRename) return useOkRes('修改影片信息 成功！')
            return useOkRes('修改影片信息 成功（设置里关闭了「按模板重命名」，目录未改动）')
        }
        return useErrorRes('修改影片信息 出错！影片不存在！')
    } catch (err) {
        console.error(err)
        return useErrorRes('修改影片信息 出错！')
    }
})
