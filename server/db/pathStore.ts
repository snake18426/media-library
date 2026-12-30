/**
 * 条目路径的存库 / 运行期转换。
 *
 * 数据库里 items.file_path / source_folder / folder 与 item_files.path 保存的是
 * 相对所属媒体库根目录的路径（统一用 `/` 分隔）；运行期与接口仍使用绝对路径。
 * 库根目录之外的路径（历史遗留 / 异常数据）按规范化后的绝对路径原样保存，保证不丢数据。
 */
import path from 'path'

const normalizeSlashes = (value: string): string => value.replace(/\\/g, '/')

/** 兼容当前平台与 Windows 盘符路径（跨平台迁移时也能识别旧绝对路径） */
export const isAbsoluteAny = (value: string): boolean =>
    Boolean(value) && (path.isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value) || /^[\\/]{2}/.test(value))

const absoluteForCompare = (value: string): string => {
    const slashed = normalizeSlashes(value)
    // 非 Windows 平台遇到 Windows 盘符路径不要交给 path.resolve（会拼上 cwd）
    if (process.platform !== 'win32' && /^[A-Za-z]:\//.test(slashed)) return slashed.replace(/\/+$/, '')
    return normalizeSlashes(path.resolve(value)).replace(/\/+$/, '')
}

/** 绝对路径 → 存库值：在库根目录下转为相对路径，否则保留绝对路径 */
export function toStoredPath(target: string, libraryFolder: string): string {
    if (!target) return ''
    if (!isAbsoluteAny(target)) return normalizeSlashes(target)
    if (!libraryFolder) return normalizeSlashes(target)
    const abs = absoluteForCompare(target)
    const root = absoluteForCompare(libraryFolder)
    const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin'
    const absKey = caseInsensitive ? abs.toLowerCase() : abs
    const rootKey = caseInsensitive ? root.toLowerCase() : root
    if (absKey === rootKey) return '.'
    if (rootKey && absKey.startsWith(`${rootKey}/`)) return abs.slice(root.length + 1)
    return abs
}

/** 存库值 → 运行期绝对路径（兼容尚未转换的绝对路径） */
export function toRuntimePath(stored: string, libraryFolder: string): string {
    if (!stored) return ''
    if (isAbsoluteAny(stored)) return path.normalize(stored)
    if (!libraryFolder) return stored
    return path.join(libraryFolder, stored)
}
