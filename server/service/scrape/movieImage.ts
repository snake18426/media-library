/**
 * 影片图片的写入与删除（封面 poster / 背景图 fanart）。
 *
 * 所有改动都即时落盘并同步标记 —— 列表卡片是按 hasPoster / hasFanart 决定要不要发图请求的，
 * 只写文件不改标记，界面上就会「明明换了图还是占位」。
 * 缩略图按源文件 mtime 自动失效，不需要手动清缓存。
 */
import { mkdir, unlink, writeFile } from 'fs/promises'
import { dirname, join, resolve } from 'path'
import { imageCandidates } from '../../libs/itemImage.ts'
import { savedImageName } from '../../libs/movieLayout.ts'
import { upsertItem } from '../../db/items.ts'

export type MovieImageKind = 'poster' | 'fanart'

/** 单张图上限：4K 图对网页没意义，只会拖慢首屏 */
const MAX_BYTES = 12 * 1024 * 1024

const syncFlags = (movie: MovieListItem): void => {
    movie.hasImages = Boolean(movie.hasPoster && movie.hasFanart)
    movie.organized = Boolean(movie.hasImages && movie.hasMetadata)
    upsertItem(movie)
}

/**
 * 写入一张图（dataURL → 文件），并把对应标记置真。
 * @param dataUrl 形如 data:image/jpeg;base64,...
 */
export async function saveMovieImage(movie: MovieListItem, kind: MovieImageKind, dataUrl: string): Promise<void> {
    if (!movie.folder) throw new Error('这部影片还没有归属目录，先重新扫描一次')
    if (!dataUrl.startsWith('data:image/')) throw new Error('图片数据无效')

    const binary = Buffer.from(dataUrl.replace(/^data:image\/\w+;base64,/, ''), 'base64')
    if (!binary.length) throw new Error('图片数据是空的')
    if (binary.length > MAX_BYTES) throw new Error('图片太大，换一张再试')

    await mkdir(movie.folder, { recursive: true })
    await writeFile(join(movie.folder, savedImageName(movie, kind)), binary)

    if (kind === 'poster') movie.hasPoster = true
    else movie.hasFanart = true
    syncFlags(movie)
}

/**
 * 删除一张图。按候选名逐个删：poster.jpg / <视频名>-poster.jpg / <模板名>-poster.jpg 都存在过，
 * 只删固定名会留下另一张，界面上看起来「删了还在」。
 * @returns 实际删掉的文件数
 */
export async function deleteMovieImage(movie: MovieListItem, kind: MovieImageKind): Promise<number> {
    const folder = movie.folder ? resolve(movie.folder) : ''
    let removed = 0
    if (folder) {
        for (const candidate of imageCandidates(movie, kind)) {
            // 只允许删影片自己目录里的文件
            if (dirname(resolve(candidate)) !== folder) continue
            try {
                await unlink(candidate)
                removed += 1
            } catch {
                // 不存在就跳过
            }
        }
    }

    if (kind === 'poster') movie.hasPoster = false
    else movie.hasFanart = false
    syncFlags(movie)
    return removed
}
