/** 按影片 id / uid 在四份列表里查找：待整理 / 已整理 / 有码影库 / 无码影库。 */
import { globalState } from './globalState.ts'
import { resolveItemId } from '../db/items.ts'

/**
 * 同一个 id 只存在于一份列表里（bucket 那套已废弃，globalState.movies 含全部已入库影片）。
 * 图片、人脸、裁剪这些按 id 取影片的接口统一走这里。
 */
export function findMovieById(id: string): MovieListItem | undefined {
    if (!id) return undefined
    return globalState.movies.find((item) => item.id === id)
}

/**
 * URL / 查询串里拿到的可能是自增 uid（新链接）也可能是 32 位 MD5（旧链接、内部调用）。
 * 直接按 id 找不到时再按 uid 解析出正式 id，两套链接长期共存。
 */
export function findMovieByRef(ref: string): MovieListItem | undefined {
    if (!ref) return undefined
    const direct = findMovieById(ref)
    if (direct) return direct
    const id = resolveItemId(ref)
    return id && id !== ref ? findMovieById(id) : undefined
}
