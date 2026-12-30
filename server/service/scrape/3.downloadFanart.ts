/** 整理步骤 3：下载背景图，优先尝试高清源。WebP 由 ffmpeg 转 JPEG（canvas 解不了 WebP）。 */
import { join } from 'path'
import { debug } from '../../utils/logger.ts'
import { spawn } from 'child_process'
import { access, unlink, writeFile } from 'fs/promises'
import { loadImage } from '../../libs/canvas.ts'
import { resolveFfmpeg } from '../../libs/ffmpeg.ts'
import { downloadImage } from '../../libs/downloadImage.ts'
import { saveImageToFile } from '../../libs/saveImage.ts'
import { imageName } from '../../libs/movieLayout.ts'

async function tryDownloadHdFanart(code: string, fanartPath: string): Promise<boolean> {
    const dmmCode = code.split('-').join('00').toLowerCase()
    const downloadUrl = `https://awsimgsrc.dmm.co.jp/dig_white/digital/video/${dmmCode}/${dmmCode}pl.jpg`
    const imageBuffer = await downloadImage(downloadUrl, 'https://dmm.co.jp')
    if (!imageBuffer) {
        return false
    }
    const img = await loadImage(imageBuffer)
    await saveImageToFile(img, 0, 0, img.width, img.height, fanartPath)
    debug('下载高清背景图成功！')
    return true
}

/** 按文件头判断 WebP：avking 等 CDN 给的背景图常是 WebP，canvas 解不了 */
const isWebpBuffer = (buffer: Buffer): boolean =>
    buffer.length > 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'

/** 用 ffmpeg 把 WebP 转成 JPEG：后续的海报裁剪依赖 canvas 可读的图 */
async function convertWebpToJpg(webpPath: string, jpgPath: string): Promise<void> {
    const ffmpeg = resolveFfmpeg()
    if (!ffmpeg) throw new Error('找不到 ffmpeg，无法转换 WebP 背景图')
    await new Promise<void>((resolve, reject) => {
        const proc = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-i', webpPath, '-frames:v', '1', '-q:v', '2', jpgPath], { windowsHide: true })
        let stderr = ''
        proc.stderr.on('data', (chunk) => {
            stderr += String(chunk)
        })
        proc.on('error', reject)
        proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg 转换失败：${stderr.slice(0, 200)}`))))
    })
}

/**
 * 下载背景图。
 * 优先用数据源给的地址（JAVBUS / JAVDB 都是 800px 左右的大图），没有地址时才退回 DMM 高清源；
 * DMM 的 ps.jpg 只有 147×200 竖版封面，当背景会很难看，因此高清兜底改用 pl.jpg。
 * @param 影片信息 影片信息对象
 * @param 是否覆盖 是否覆盖已存在的文件
 */
export async function downloadFanart(movieInfo: MovieListItem, shouldOverwrite = false): Promise<void> {
    const fanartPath = join(movieInfo.folder, imageName(movieInfo, 'fanart'))
    if (!shouldOverwrite) {
        try {
            await access(fanartPath)
            debug('背景图已存在无需下载！')
            return
        } catch {
            // 文件不存在时继续下载
        }
    }

    if (!movieInfo.fanartUrl && (movieInfo.fanartCandidates?.length || 0) === 0) {
        if (!movieInfo.uncensored && (await tryDownloadHdFanart(movieInfo.code, fanartPath))) {
            return
        }
        throw new Error('背景图下载地址不存在！')
    }

    // 按优先级尝试主地址与多源候选地址；某个图床在当前网络不可达时自动换下一个
    const candidates = [...new Set([movieInfo.fanartUrl, ...(movieInfo.fanartCandidates || [])].map((url) => String(url || '').trim()).filter(Boolean))]
    let imageBuffer: Buffer | null = null
    for (const url of candidates) {
        imageBuffer = await downloadImage(url, movieInfo.sourceUrl)
        if (imageBuffer?.length) break
    }
    // 全部候选都失败时，有码片再退回 DMM 高清源兜底
    if (!imageBuffer?.length && !movieInfo.uncensored) {
        if (await tryDownloadHdFanart(movieInfo.code, fanartPath)) return
    }
    if (!imageBuffer) {
        throw new Error('下载背景图失败！')
    }
    if (!Buffer.isBuffer(imageBuffer)) {
        throw new Error('背景图数据不是有效的 Buffer')
    }

    if (isWebpBuffer(imageBuffer)) {
        // WebP：canvas 解不了，先落盘再用 ffmpeg 转 jpg
        const tmpPath = `${fanartPath}.webp`
        try {
            await writeFile(tmpPath, imageBuffer)
            await convertWebpToJpg(tmpPath, fanartPath)
            debug('WebP 背景图已转换为 JPG')
        } catch (err) {
            console.warn(`WebP 背景图转换失败，原样落盘：${err instanceof Error ? err.message : err}`)
            await writeFile(fanartPath, imageBuffer)
        } finally {
            await unlink(tmpPath).catch((): void => undefined)
        }
        return
    }

    try {
        const img = await loadImage(imageBuffer)
        await saveImageToFile(img, 0, 0, img.width, img.height, fanartPath)
        debug('下载背景图', '成功')
    } catch (err) {
        // 其他 canvas 解不了的格式也原样落盘兜底，别让整个刮削失败
        console.warn(`背景图解码失败，原样落盘：${err instanceof Error ? err.message : err}`)
        await writeFile(fanartPath, imageBuffer)
    }
}
