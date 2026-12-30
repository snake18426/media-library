/** 整理步骤 7：原始目录无剩余大文件时删除。 */
import { join, resolve } from 'path'
import { readdir, stat, rm } from 'fs/promises'
import { globalState } from '../../libs/globalState.ts'
import { listLibraries } from '../../db/libraries.ts'

/**
 * @param {影片信息类} 影片信息
 * @returns {Promise<void>}
 * */
export async function deleteSourceFolder(movieInfo: MovieListItem): Promise<void> {
    if (!movieInfo.inSubfolder) {
        /* 不是子目录，不用删除 */
        return
    }
    if (movieInfo.sourceFolder === movieInfo.folder) {
        /* 同一个目录不能删除 */
        return
    }
    /*
     * 媒体库目录本身绝不能删：扁平布局下「整理」就是把文件挪到库根目录，
     * 再去删「源目录」如果两者恰好是同一个库，等于把整个库连片带图一起删了。
     */
    const target = resolve(movieInfo.sourceFolder).toLowerCase()
    if (listLibraries().some((library) => resolve(library.folder).toLowerCase() === target)) return
    try {
        /* 读取文件夹 */
        const fileList = await readdir(movieInfo.sourceFolder, { withFileTypes: true })
        let largeFileCount = 0
        for (const info of fileList) {
            if (info.isFile()) {
                const filePath = join(movieInfo.sourceFolder, info.name)
                // 如果文件大于100MB，则认为是视频文件
                if ((await stat(filePath)).size > globalState.scrapeSettings.minVideoSizeMB * 1024 * 1024) {
                    largeFileCount++
                }
            }
        }
        // 如果文件夹中没有大于100MB的视频文件，则删除文件夹
        if (largeFileCount === 0) {
            await rm(movieInfo.sourceFolder, { force: true, recursive: true })
        }
    } catch (err) {
        console.error(err)
    }
}
