/**
 * 删除影片的磁盘部分。
 *
 * 只做「列出清单 → 逐个删 → 删空目录」，不做递归强删：
 * 视频目录里可能还有同系列的分集、别的影片，甚至用户的其它文件，
 * 一旦 `rm -rf` 就收不回来。目录只在彻底空掉之后才一并删除。
 *
 * 所有路径都必须落在媒体库根目录内，否则整单拒绝——否则一个错误的
 * filePath（比如 ./media 之外的路径）就能把库外的东西删掉。
 */
import fs from 'fs'
import path from 'path'
import { isUnderPath } from './pathUtils.ts'

/** 固定命名的附属文件：刮削时海报与背景都直接写在影片目录下 */
const FIXED_SIDECARS = ['poster.jpg', 'fanart.jpg', 'poster.png', 'fanart.png']

/** 与视频同名 / 同番号的附属文件后缀（NFO、旧版海报、外挂字幕） */
const STEM_SUFFIXES = ['.nfo', '-poster.jpg', '-fanart.jpg', '.vtt', '.srt', '.ass', '.ssa']

export interface MovieFilePlan {
    /** 待删除的文件（已去重，只含磁盘上确实存在的） */
    files: string[]
    /** 删完文件后尝试删除的空目录；null 表示不动目录 */
    folder: string | null
    /** 落在媒体库目录之外的候选路径：出现即整单拒绝 */
    outside: string[]
}

const exists = (target: string): boolean => {
    try {
        return fs.statSync(target).isFile()
    } catch {
        return false
    }
}

/** 同一路径在大小写、分隔符上写法不同也要去重（Windows 下很常见） */
const dedupe = (list: string[]): string[] => {
    const seen = new Set<string>()
    const result: string[] = []
    for (const item of list) {
        const key = path.resolve(item).replace(/\\/g, '/').toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        result.push(item)
    }
    return result
}

/** 目录是不是媒体库根目录本身：根目录永远不删 */
const isLibraryRoot = (dir: string, roots: string[]): boolean =>
    roots.some((root) => {
        if (!root) return false
        return path.resolve(root).replace(/\\/g, '/').toLowerCase() === path.resolve(dir).replace(/\\/g, '/').toLowerCase()
    })

/**
 * 生成删除清单。
 * @param movie 目标影片（用 filePath / folder / code 三个字段）
 * @param roots 允许操作的媒体库根目录
 */
export function planMovieFileDeletion(movie: MovieListItem, roots: string[]): MovieFilePlan {
    const video = movie.filePath || ''
    const dir = movie.folder || (video ? path.dirname(video) : '')
    const stem = video ? path.basename(video, path.extname(video)) : movie.code || ''

    const candidates: string[] = []
    if (video) candidates.push(video)
    if (dir) {
        for (const name of FIXED_SIDECARS) candidates.push(path.join(dir, name))
        for (const suffix of STEM_SUFFIXES) {
            if (stem) candidates.push(path.join(dir, stem + suffix))
            // 番号与文件名不一定一致（如 [abc-123] 整理成 abc-123.mp4），两个都试
            if (movie.code && movie.code !== stem) candidates.push(path.join(dir, movie.code + suffix))
        }
    }

    const files: string[] = []
    const outside: string[] = []
    for (const candidate of dedupe(candidates)) {
        if (!exists(candidate)) continue
        if (!roots.some((root) => isUnderPath(root, candidate))) {
            outside.push(candidate)
            continue
        }
        files.push(candidate)
    }

    const folder = dir && roots.some((root) => isUnderPath(root, dir)) && !isLibraryRoot(dir, roots) ? dir : null

    return { files, folder, outside }
}

export interface MovieFileResult {
    /** 实际删掉的文件数 */
    deleted: number
    /** 目录是否被一并删除 */
    removedFolder: boolean
    /** 目录里剩下的东西（有分集或用户自己的文件时不清空，读出来给提示） */
    keptFolderFiles: string[]
}

/** 按清单落盘：删文件 → 目录空了才删目录 */
export function deleteMovieFiles(plan: MovieFilePlan): MovieFileResult {
    let deleted = 0
    for (const file of plan.files) {
        try {
            fs.unlinkSync(file)
            deleted += 1
        } catch {
            // 已经被别的进程删掉、或者没有权限：跳过就好，不影响条目本身清理
        }
    }

    let removedFolder = false
    const keptFolderFiles: string[] = []
    if (plan.folder) {
        try {
            const rest = fs.readdirSync(plan.folder)
            if (rest.length === 0) {
                fs.rmdirSync(plan.folder)
                removedFolder = true
            } else {
                keptFolderFiles.push(...rest)
            }
        } catch {
            // 目录不存在或没有权限，当作没动过
        }
    }

    return { deleted, removedFolder, keptFolderFiles }
}
