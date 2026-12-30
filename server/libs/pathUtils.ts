/** 路径工具：判断目标是否位于根目录之下（跨平台、大小写不敏感）。 */
import path from 'path'

const normalize = (value: string): string => path.resolve(value).replace(/\\/g, '/').toLowerCase()

/** target 是否等于 root 或位于 root 之下 */
export function isUnderPath(root: string, target: string): boolean {
    if (!root || !target) return false
    const base = normalize(root)
    const full = normalize(target)
    return full === base || full.startsWith(`${base}/`)
}

/**
 * 解析为规范化的绝对路径；输入为空、不是字符串或解析失败时返回 null。
 * 不做存在性检查——调用方按需 stat。
 */
export function safeResolvePath(target: string, base?: string): string | null {
    if (typeof target !== 'string' || !target.trim()) return null
    try {
        const resolved = base ? path.resolve(base, target) : path.resolve(target)
        return resolved
    } catch {
        return null
    }
}

/** target 是否位于 roots 任一目录之下；roots 为空时视为未限制（首启场景） */
export function isUnderAnyRoot(target: string, roots: string[]): boolean {
    if (!roots.length) return true
    return roots.some((root) => isUnderPath(root, target))
}
