/** 递归遍历目录，收集 [目录, 文件名] 列表。 */
import { readdir } from 'fs/promises'
import { join } from 'path'

/**
 * 递归遍历目录，把视频文件以 [目录, 文件名] 形式收集到 filterTask。
 * 识别常见容器格式；子目录会继续递归。
 */
export async function walkVideoFiles(scanPath: string, filterTask: [string, string][]): Promise<void> {
    const fileEntries = await readdir(scanPath, { withFileTypes: true })
    for (const fileEntry of fileEntries) {
        if (fileEntry.isFile()) {
            const lowerFileName = fileEntry.name.toLowerCase()
            // 判断是视频文件
            if (
                !lowerFileName.endsWith('.mkv') &&
                !lowerFileName.endsWith('.mp4') &&
                !lowerFileName.endsWith('.avi') &&
                !lowerFileName.endsWith('.asf') &&
                !lowerFileName.endsWith('.wmv') &&
                !lowerFileName.endsWith('.ts') &&
                !lowerFileName.endsWith('.rmvb') &&
                !lowerFileName.endsWith('.rm')
            ) {
                continue
            }
            filterTask.push([scanPath, fileEntry.name])
        } else if (fileEntry.isDirectory()) {
            await walkVideoFiles(join(scanPath, fileEntry.name), filterTask)
        }
    }
}
