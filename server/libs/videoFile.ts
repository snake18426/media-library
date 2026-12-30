/**
 * 解析影片对应的本地视频文件。
 * 整理后的文件名为「番号 + 扩展名」，分集视频为「番号-cd1..cd5」；
 * 尚未整理的影片还在源目录里，退回 filePath。
 */
import fs from 'fs'
import path from 'path'

/** 分集视频最多支持的集数，与 moveVideoFile 保持一致 */
const MAX_PARTS = 5

export interface VideoPart {
    /** 序号，从 0 开始，对应 stream 接口的 part 参数 */
    index: number
    /** 展示名：全片 / 第 1 集 */
    label: string
    /** 绝对路径 */
    filePath: string
    /** 文件大小（字节） */
    size: number
}

/**
 * 路径身份键：Windows / macOS 默认不区分大小写。
 * 以前按原样字符串去重，`fc2-2575268.mp4` 与 `FC2-2575268.mp4` 明明是同一个文件，
 * 却被算成两集 —— 详情页显示「2 个文件」，实际只有一个视频。
 */
const samePathKey = (filePath: string): string => {
    const absolute = path.resolve(filePath)
    return process.platform === 'win32' || process.platform === 'darwin' ? absolute.toLowerCase() : absolute
}

/** 存在才收进候选，避免把不存在的分集算成一集 */
function collect(list: VideoPart[], filePath: string, label: string): void {
    if (!filePath) return
    const absolute = path.resolve(filePath)
    // 同一文件可能有多个候选路径（整理后的 code.mp4 与原始 fileName.mp4 常常只差大小写），按路径身份键去重
    const key = samePathKey(absolute)
    if (list.some((part) => samePathKey(part.filePath) === key)) return
    try {
        const stat = fs.statSync(absolute)
        if (!stat.isFile()) return
        list.push({ index: list.length, label, filePath: absolute, size: stat.size })
    } catch {
        // 文件不存在：跳过该候选
    }
}

/**
 * 找出该影片可播放的所有文件，按集数排序。
 * 单文件影片返回一条；分集影片返回多条供播放器切换。
 */
export function resolveVideoParts(movieInfo: MovieListItem): VideoPart[] {
    const parts: VideoPart[] = []
    const { folder, code, extension, fileName, filePath } = movieInfo
    const ext = extension || '.mp4'
    /*
     * 扁平布局下视频叫「模板名.mp4」，分集叫「模板名-cd1.mp4」，
     * 既不是番号也不是扫描时的原文件名 —— 用 filePath 的主干补上这组候选。
     */
    // 分集文件的 filePath 本身是「主干-cd1」，要先去掉 -cdN 才能拼出兄弟分集
    const stem = filePath ? path.basename(filePath, path.extname(filePath)).replace(/-cd\d+$/i, '') : ''

    // 分集：整理后的命名统一是 code-cd1..cd5 / 模板名-cd1..cd5
    for (let i = 1; i <= MAX_PARTS; i++) {
        if (stem) collect(parts, path.join(folder || '', `${stem}-cd${i}${ext}`), `第 ${i} 集`)
        collect(parts, path.join(folder || '', `${code}-cd${i}${ext}`), `第 ${i} 集`)
    }
    if (parts.length) return parts

    // 单文件：优先整理后的位置，其次扫描时的原路径
    collect(parts, path.join(folder || '', `${code}${ext}`), '全片')
    collect(parts, filePath, '全片')
    collect(parts, path.join(folder || '', `${fileName}${ext}`), '全片')

    return parts
}

/** 按扩展名推断 MIME；浏览器不支持的容器也能正确下载而非被当作文本 */
export function videoMimeType(filePath: string): string {
    const mime: Record<string, string> = {
        '.mp4': 'video/mp4',
        '.m4v': 'video/mp4',
        '.webm': 'video/webm',
        '.mkv': 'video/x-matroska',
        '.avi': 'video/x-msvideo',
        '.mov': 'video/quicktime',
        '.wmv': 'video/x-ms-wmv',
        '.flv': 'video/x-flv',
        '.ts': 'video/mp2t',
        '.m2ts': 'video/mp2t',
        '.mpg': 'video/mpeg',
        '.mpeg': 'video/mpeg',
        '.rmvb': 'application/vnd.rn-realmedia-vbr',
        '.iso': 'application/x-iso9660-image'
    }
    return mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
}
