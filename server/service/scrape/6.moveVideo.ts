/** 整理步骤 6：按分集规则移动 / 重命名视频文件。 */
import { isAbsolute, join } from 'path'
import { access, rename } from 'fs/promises'
import { videoName } from '../../libs/movieLayout.ts'

/**
 * @param {影片信息类} 影片信息 影片信息
 * @param {string} 目标文件夹 目标文件夹
 * @returns {Promise<void>}
 * */
export async function moveVideoFile(movieInfo: MovieListItem, targetFolder: string): Promise<void> {
    const filesToMove: [string, string][] = []
    if (movieInfo.fileName.toUpperCase().endsWith('A')) {
        // AB视频 IPZ-127A, IPZ-127B
        const oldPathA = join(movieInfo.sourceFolder, movieInfo.fileName.slice(0, -1) + 'A' + movieInfo.extension)
        const newPathA = join(movieInfo.folder, videoName(movieInfo, movieInfo.extension, 1))
        filesToMove.push([oldPathA, newPathA])

        const oldPathB = join(movieInfo.sourceFolder, movieInfo.fileName.slice(0, -1) + 'B' + movieInfo.extension)
        try {
            await access(oldPathB)
            const newPathB = join(movieInfo.folder, videoName(movieInfo, movieInfo.extension, 2))
            filesToMove.push([oldPathB, newPathB])
        } catch {
            // 分集文件不存在时跳过
        }
    } else if (movieInfo.fileName.toUpperCase().endsWith('CD1')) {
        // 分集视频 格式 IPZ-127-CD1 或者 IPZ-127_CD1 都支持，但是[-_]必须有,最多支持5个视频
        for (let i = 1; i < 5; i++) {
            const oldPath = join(movieInfo.sourceFolder, movieInfo.fileName.slice(0, -1) + i + movieInfo.extension)
            try {
                await access(oldPath)
                const newPath = join(movieInfo.folder, videoName(movieInfo, movieInfo.extension, i))
                filesToMove.push([oldPath, newPath])
            } catch {
                // 分集文件不存在时跳过
            }
        }
    } else if (movieInfo.fileName.toUpperCase().endsWith('_1')) {
        // 分集视频 格式 IPZ-127_1 都支持，但是_必须有,最多支持5个视频
        for (let i = 1; i < 5; i++) {
            const oldPath = join(movieInfo.sourceFolder, movieInfo.fileName.slice(0, -2) + '_' + i + movieInfo.extension)
            try {
                await access(oldPath)
                const newPath = join(movieInfo.folder, videoName(movieInfo, movieInfo.extension, i))
                filesToMove.push([oldPath, newPath])
            } catch {
                // 分集文件不存在时跳过
            }
        }
    } else {
        const newPath = join(movieInfo.folder, videoName(movieInfo, movieInfo.extension))
        filesToMove.push([movieInfo.filePath, newPath])
    }

    for (const infoArray of filesToMove) {
        let oldPath = infoArray[0]
        let newPath = infoArray[1]
        if (!isAbsolute(oldPath)) {
            oldPath = join(targetFolder, '../' + oldPath)
        }
        if (!isAbsolute(newPath)) {
            newPath = join(targetFolder, '../' + newPath)
        }
        if (oldPath !== newPath) {
            await rename(oldPath, newPath)
        }
    }
    /*
     * 落位之后 filePath 必须指向真实文件：播放的分集解析、分集探测、图片同名匹配
     * 都以它为基准。以前不更新，扁平布局下（文件名是模板名而不是番号）就会找不到文件。
     */
    const single = filesToMove[0]
    if (single && single[1]) {
        movieInfo.filePath = single[1]
        movieInfo.fileName = single[1].slice(single[1].lastIndexOf('\\') + 1, single[1].length - movieInfo.extension.length)
        // sourceFolder 保持原样：删源目录那一步还要用它定位要删的目录
    }
}
