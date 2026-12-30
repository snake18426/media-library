/** 整理步骤 4：下载海报图。 */
import { join } from 'path'
import { debug } from '../../utils/logger.ts'
import { loadImage } from '../../libs/canvas.ts'
import { access } from 'fs/promises'
import { downloadImage } from '../../libs/downloadImage.ts'
import { saveImageToFile } from '../../libs/saveImage.ts'
import { imageName } from '../../libs/movieLayout.ts'

/**
 * @param {影片信息类} 影片信息 影片信息
 * @param {boolean} 是否覆盖 是否覆盖已存在的文件
 * @returns {Promise<void>}
 * */
export async function downloadPoster(movieInfo: MovieListItem, shouldOverwrite = false): Promise<void> {
    const posterPath = join(movieInfo.folder, imageName(movieInfo, 'poster'))

    if (!shouldOverwrite) {
        try {
            await access(posterPath)
            debug('海报图已存在无需下载！')
            return
        } catch {
            // 文件不存在时继续下载
        }
    }

    if (!movieInfo.posterUrl) {
        throw new Error('海报图下载地址不存在！')
    }

    const imageBuffer = await downloadImage(movieInfo.posterUrl, movieInfo.sourceUrl)
    if (!imageBuffer) {
        throw new Error('下载海报图失败！')
    }
    if (!Buffer.isBuffer(imageBuffer)) {
        throw new Error('海报图数据不是有效的 Buffer')
    }
    try {
        const img = await loadImage(imageBuffer)
        await saveImageToFile(img, 0, 0, img.width, img.height, posterPath)
        debug('下载海报图', '成功')
    } catch (err) {
        console.error('处理或保存图片失败:', err instanceof Error ? err.message : err)
        throw new Error('图片转换或写入失败', { cause: err })
    }
}
