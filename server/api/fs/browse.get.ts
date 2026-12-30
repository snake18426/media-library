/** 目录浏览：给「添加影片库」的目录选择器用，只返回目录、不读文件内容。 */
import fs from 'fs'
import path from 'path'

/** Windows 上枚举可用盘符；其它平台直接从根目录开始 */
async function listDrives(): Promise<string[]> {
    if (process.platform !== 'win32') return [path.parse(process.cwd()).root || '/']
    const drives: string[] = []
    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
        const root = `${letter}:\\`
        try {
            await fs.promises.access(root)
            drives.push(root)
        } catch {
            // 无权限的盘符忽略
        }
    }
    return drives
}

/** 列出一层子目录；读不了的目录（权限 / 断链）直接跳过 */
async function listChildDirs(target: string): Promise<{ name: string; path: string }[]> {
    let entries: fs.Dirent[]
    try {
        entries = await fs.promises.readdir(target, { withFileTypes: true })
    } catch {
        return []
    }
    return entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('$'))
        .map((entry) => ({ name: entry.name, path: path.join(target, entry.name) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
}

export default defineEventHandler(async (event) => {
    const { path: rawPath } = getQuery(event)
    const requested = typeof rawPath === 'string' ? rawPath.trim() : ''

    // 没传路径：返回盘符 / 根目录，作为选择器的起点
    if (!requested) {
        return { path: '', parent: null, drives: await listDrives(), entries: [] }
    }

    let target: string
    try {
        target = path.resolve(requested)
    } catch {
        return useErrorRes('路径不合法')
    }

    let stat: fs.Stats
    try {
        stat = await fs.promises.stat(target)
    } catch {
        return useErrorRes('目录不存在或不可访问')
    }
    if (!stat.isDirectory()) return useErrorRes('不是目录')

    const parent = path.dirname(target)
    return {
        path: target,
        parent: parent === target ? null : parent,
        drives: await listDrives(),
        entries: await listChildDirs(target)
    }
})
