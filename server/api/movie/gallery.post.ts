/**
 * 剧照管理接口：按序号删除、追加上传影片目录 extrafanart/ 下的图片。
 * 上传走 dataURL（编辑面板本地选图），文件按现有最大序号往后排，不覆盖已有剧照。
 */
import { access, mkdir, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { extrasFolder } from '../../libs/movieLayout.ts'
import { imageExtension, listGalleryFiles } from '../../service/scrape/8.extras.ts'

/** dataURL → Buffer；非图片或空内容直接报错 */
const decodeDataUrl = (data: string): Buffer => {
    const base64 = data.replace(/^data:image\/\w+;base64,/, '')
    const buffer = Buffer.from(base64, 'base64')
    if (!buffer.length) throw new Error('图片内容为空')
    return buffer
}

export default defineEventHandler(async (event) => {
    try {
        const { key, add, remove } = await readBody(event)
        const movie = findMovieByRef(String(key || ''))
        if (!movie) return useErrorRes('影片不存在，可能已被重新扫描')
        if (!movie.folder || (await access(movie.folder).catch((): null => null) === null)) {
            return useErrorRes('影片还没有整理目录，先完成刮削再管理剧照')
        }
        // 必须和 listGalleryFiles / readGalleryFile 用同一个目录：扁平布局下剧照在 extrafanart/<模板名>/，
        // 写死 folder/extrafanart 会删错文件（甚至删到根目录的同名图），上传也会写到列表看不到的地方。
        const dir = extrasFolder(movie)

        // 删除：按当前排序的索引倒序删，前面的删除不会影响后面的索引
        if (Array.isArray(remove) && remove.length) {
            const files = await listGalleryFiles(movie)
            for (const index of [...remove].map(Number).filter((n) => Number.isInteger(n) && n >= 0).sort((a, b) => b - a)) {
                const target = files[index]
                if (target) await unlink(join(dir, target)).catch((): void => undefined)
            }
        }

        // 上传：从现有最大序号往后排，按文件头判断真实扩展名落盘
        if (Array.isArray(add) && add.length) {
            await mkdir(dir, { recursive: true })
            const files = await listGalleryFiles(movie)
            let next = files.reduce((max, name) => Math.max(max, Number.parseInt(name, 10) || 0), 0) + 1
            for (const data of add) {
                const buffer = decodeDataUrl(String(data))
                await writeFile(join(dir, `${String(next).padStart(2, '0')}${imageExtension(buffer)}`), buffer)
                next += 1
            }
        }

        return useOkRes('剧照已更新')
    } catch (err) {
        console.error(err)
        return useErrorRes(err instanceof Error ? err.message : '剧照更新失败')
    }
})
