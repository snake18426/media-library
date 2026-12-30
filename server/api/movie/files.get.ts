/**
 * 影片的媒体文件清单：详情页「文件」块用。
 * 返回每个分集的容器 / 编码 / 分辨率 / 音轨，数据来自 item_files（扫描时探测好的）。
 * 还没探测过的分集标 probed=false，前端据此给出「识别一下」入口。
 */
import path from 'node:path'
import fs from 'node:fs'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { resolveVideoParts } from '../../libs/videoFile.ts'
import { countItemsNeedingFiles, loadItemFiles, type MediaFile } from '../../db/itemFiles.ts'
import { resolveMediaFile } from '../../libs/securePath.ts'

export default defineEventHandler(async (event) => {
    const key = String(getQuery(event).key || '')
    if (!key) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少影片 id')
    }
    const movie = findMovieByRef(key)
    if (!movie) {
        setResponseStatus(event, 404)
        return useErrorRes('影片不存在，可能已被重新扫描')
    }

    const stored = new Map(loadItemFiles(movie.id).map((file) => [file.path, file]))
    const parts = await Promise.all(
        resolveVideoParts(movie).map(async (part) => {
        const row: MediaFile | undefined = stored.get(part.filePath)
        let size = part.size
        if (!size && resolveMediaFile(part.filePath)) {
            try {
                size = (await fs.promises.stat(part.filePath)).size
            } catch {
                size = 0
            }
        }
        return {
            index: part.index,
            label: part.label,
            fileName: path.basename(part.filePath),
            container: row?.container || path.extname(part.filePath).toLowerCase(),
            size,
            duration: row?.duration || 0,
            width: row?.width || 0,
            height: row?.height || 0,
            bitrate: row?.bitrate || 0,
            videoCodec: row?.videoCodec || '',
            audioCodec: row?.audioCodec || '',
            hasAudio: row?.hasAudio ?? false,
            audioTrackCount: row?.audioTracks.length || 0,
            subtitleTrackCount: row?.subtitleTracks.length || 0,
            probed: Boolean(row),
            probedAt: row?.probedAt || 0
        }
        })
    )

    return {
        key: movie.id,
        parts,
        /** 任一分集还没有编码信息：详情页据此提示可以再识别一次 */
        needsProbe: parts.some((part) => !part.probed),
        /** 整库还有多少条没探测，批量入口用得上 */
        pending: countItemsNeedingFiles()
    }
})
