/** 整理步骤 2：按命名模板创建影片目录并写入 NFO。 */
import { existsSync } from 'fs'
import { join } from 'path'
import { mkdir, readdir } from 'fs/promises'
import { generateNfoFile } from '../../libs/nfo.ts'
import { freeBase, templateName, useSubfolder } from '../../libs/movieLayout.ts'

/** 目录里是否已经有 NFO：有就说明这片目录已经归属某部影片 */
const hasNfo = async (folder: string): Promise<boolean> => {
    const entries = await readdir(folder).catch((): string[] => [])
    return entries.some((name) => name.toLowerCase().endsWith('.nfo'))
}

/**
 * 计算影片在媒体库中的目标目录，并按需创建。
 * 已整理过的影片（已有 NFO）可以只调用它来定位目录，不必重写 NFO。
 *
 * 两种布局由设置 subfolderPerMovie 决定：
 * - 开：库/模板名/，视频与图片都在里面
 * - 关：直接落在库目录，文件名用模板名做前缀（整理时把 fileBase 定下来）
 *
 * @param {影片信息类} 影片信息 影片信息
 * @param {string} 目标文件夹 目标文件夹
 * @returns {Promise<string>} 影片目录绝对路径
 */
export async function resolveMovieFolder(movieInfo: MovieListItem, targetFolder: string): Promise<string> {
    // 扁平布局：目录就是库目录，名字冲突在文件名层面解决
    if (!useSubfolder()) {
        movieInfo.fileBase = movieInfo.fileBase || freeBase(movieInfo, targetFolder)
        await mkdir(targetFolder, { recursive: true }).catch((): void => undefined)
        return targetFolder
    }

    let movieFolder = join(targetFolder, templateName(movieInfo))

    /*
     * 重名防护：命名模板不含 $code（或无码片没识别码）时，两部影片可能算出同一个目录名。
     * 目标目录已存在、又不是这部影片现在住的目录、里面还躺着别人的 NFO —— 说明被占了，
     * 追加「 -2 / -3 …」找空位，避免两部影片的 NFO / 图片互相覆盖。
     */
    if (movieFolder !== movieInfo.sourceFolder && movieFolder !== movieInfo.folder && existsSync(movieFolder) && (await hasNfo(movieFolder))) {
        let seq = 2
        let candidate = `${movieFolder} ${seq}`
        while (existsSync(candidate) && (await hasNfo(candidate))) {
            seq += 1
            candidate = `${movieFolder} ${seq}`
        }
        movieFolder = candidate
    }

    if (movieFolder !== movieInfo.sourceFolder) {
        // 创建影片文件夹
        await mkdir(movieFolder, { recursive: true })
    }
    return movieFolder
}

/**
 * 创建影片目录并写入 NFO。
 * @param {影片信息类} 影片信息 影片信息
 * @param {string} 目标文件夹 目标文件夹
 * @returns {Promise<void>}
 * */
export async function createNfoFile(movieInfo: MovieListItem, targetFolder: string): Promise<void> {
    if (!movieInfo || !movieInfo.code) {
        throw new Error('缺少必要参数！')
    }
    movieInfo.folder = await resolveMovieFolder(movieInfo, targetFolder)
    await generateNfoFile(movieInfo)
}
