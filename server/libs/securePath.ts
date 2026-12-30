/**
 * 媒体文件路径守卫：文件类接口在读取 / 串流前统一过一遍。
 * - 解析为规范化绝对路径，拒绝空值与无法解析的非法路径；
 * - 已配置媒体库时，文件必须落在某个已注册库目录之内，避免越权读到库外文件。
 */
import { listLibraries } from '../db/libraries.ts'
import { isUnderAnyRoot, safeResolvePath } from './pathUtils.ts'

/** 校验通过返回规范化绝对路径；不合法或越权返回 null */
export function resolveMediaFile(target: string): string | null {
    const resolved = safeResolvePath(target)
    if (!resolved) return null
    const folders = listLibraries().map((library) => library.folder)
    if (!isUnderAnyRoot(resolved, folders)) return null
    return resolved
}
