/** 裁剪封面：支持固定右半边 / AI 人脸 / 手动选框三种方式。 */
import { findMovieByRef } from '../../libs/findMovie.ts'
import { resolveItemImage } from '../../libs/itemImage.ts'
import { cropPoster, cropPosterByMode } from '../../service/scrape/5.cropPoster.ts'
import { warmThumbs } from '../../service/thumbs.ts'
import type { CropBox, CropMode, FaceRect } from '../../service/scrape/5.cropPoster.ts'

const CROP_MODES: CropMode[] = ['right', 'face', 'manual']

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const id = typeof body.id === 'string' ? body.id : ''
    if (!id) return useErrorRes('缺少影片 id')

    // 待整理、已整理、影库三类列表里的影片都能裁
    const movie = findMovieByRef(id)
    if (!movie) return useErrorRes('影片不存在，请重新扫描')

    // 背景图支持 fanart.* / <视频名>-fanart.* / 与视频同名的图片
    const fanartPath = resolveItemImage(movie, 'fanart')
    if (!fanartPath) {
        return useErrorRes('背景图不存在，无法裁剪封面；请使用完整的「开始整理」')
    }

    const mode = CROP_MODES.includes(body.mode) ? (body.mode as CropMode) : undefined
    const box = body.box as CropBox | undefined
    const faceBox = body.faceBox as FaceRect | undefined

    try {
        if (mode) {
            await cropPosterByMode(movie, mode, box, faceBox, 'saved')
        } else {
            // 未指定方式：沿用原有策略（DMM 高清优先 → 按有无码决定裁法）
            await cropPoster(movie, true)
        }
    } catch (err) {
        return useErrorRes(err instanceof Error ? err.message : '裁剪封面失败')
    }

    // 按实际存在的封面路径检查：扁平布局是「视频名-poster.jpg」，不能写死 poster.jpg
    if (!resolveItemImage(movie, 'poster')) {
        return useErrorRes(mode ? '未能生成封面，请检查背景图是否完整后重试' : '未能生成封面，请检查「人脸识别裁剪」设置是否开启')
    }

    movie.hasPoster = true
    movie.hasImages = movie.hasFanart && movie.hasPoster
    // 新封面生成后立刻刷新列表缩略图，翻列表时不用等现生成
    await warmThumbs([movie]).catch((): void => undefined)
    return { msg: '封面已生成' }
})
