/**
 * 媒体文件探测：把每个分集的容器 / 编码 / 分辨率 / 音轨写进 item_files。
 *
 * 触发点有三处：扫描结束后后台批量补、详情页卡片上的「重新识别」、统计页的手动补探测。
 * ffprobe 很贵，所以：
 * 1) 只处理「签名为空」或「签名与文件指纹不一致」的条目；
 * 2) 同一文件在同一次进程内按 mtime 缓存（probeVideo 自带）；
 * 3) 连续失败到阈值就熔断，避免没有 ffprobe 的环境把日志刷满。
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { probeVideoAsync } from '../../libs/ffmpeg.ts'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { globalState } from '../../libs/globalState.ts'
import { resolveVideoParts } from '../../libs/videoFile.ts'
import { setVideoSize } from '../../db/items.ts'
import { countItemsNeedingFiles, listItemsNeedingFiles, replaceItemFiles, setFilesSignature, type MediaFile } from '../../db/itemFiles.ts'

/** 连续失败这么多次就认为环境里没有可用的 ffprobe，直接停手 */
const FAIL_BREAKER = 6

export interface MediaProbeResult {
    /** 参与探测的条目数 */
    scanned: number
    /** 探测成功（写出了至少一条文件记录）的条目数 */
    done: number
    /** 什么都没探到的条目数 */
    failed: number
    /** 还剩多少条没探测 */
    remaining: number
    aborted: boolean
}

/** 粗略签名：路径 + 大小 + 修改时间。任一变化都会让 ffprobe 重跑 */
const signatureOf = (files: { path: string; size: number; mtime: number }[]): string => {
    const joined = files.map((file) => `${path.basename(file.path)}:${file.size}:${Math.floor(file.mtime)}`).join('|')
    return createHash('sha1').update(joined).digest('hex').slice(0, 16)
}

/**
 * 探测单个条目的全部分集并落库。
 * 探测失败也写记录（编码为空），这样详情页能区分「没识别」和「识别了但读不出编码」。
 */
export async function probeItemMedia(itemId: string): Promise<{ parts: number; probed: number }> {
    const movie = findMovieByRef(itemId)
    if (!movie) return { parts: 0, probed: 0 }

    const parts = resolveVideoParts(movie)
    if (!parts.length) {
        // 文件都不在了：清掉旧记录，签名留空等下次扫描重新判定
        replaceItemFiles(itemId, [])
        setFilesSignature(itemId, '')
        return { parts: 0, probed: 0 }
    }

    const now = Date.now()
    const files: MediaFile[] = []
    let probed = 0
    for (const part of parts) {
        let mtime = 0
        try {
            mtime = (await fs.promises.stat(part.filePath)).mtimeMs
        } catch {
            // 文件读不到就当 0，下面探测会返回空结果
        }
        const probe = await probeVideoAsync(part.filePath)
        if (probe.duration || probe.videoCodec) probed += 1
        files.push({
            partIndex: part.index,
            label: part.label,
            path: part.filePath,
            size: part.size,
            mtime,
            duration: probe.duration,
            width: probe.width,
            height: probe.height,
            bitrate: probe.bitrate,
            container: path.extname(part.filePath).toLowerCase(),
            videoCodec: probe.videoCodec,
            audioCodec: probe.audioCodec,
            hasAudio: probe.hasAudio,
            audioTracks: (probe.tracks || []).filter((track) => track.type === 'audio'),
            subtitleTracks: (probe.tracks || []).filter((track) => track.type === 'subtitle'),
            probedAt: now
        })
    }

    replaceItemFiles(itemId, files)
    setFilesSignature(itemId, signatureOf(files))

    // 列表与统计仍看 items.width/height：用首集回填，保持老页面不用改
    const first = files[0]
    if (first?.width && first.height) {
        setVideoSize(itemId, first.width, first.height)
        for (const list of [globalState.movies]) {
            const hit = list.find((item) => item.id === itemId)
            if (hit) {
                hit.width = first.width
                hit.height = first.height
            }
        }
    }

    return { parts: files.length, probed }
}

/**
 * 批量补探测：扫描结束后调用，也可以由接口按批驱动。
 * 写库与内存同步都在 probeItemMedia 里，这里只负责调度与熔断。
 */
export async function probePendingMedia(limit = 60, concurrency = 3): Promise<MediaProbeResult> {
    const targets = listItemsNeedingFiles(limit)
    let cursor = 0
    let done = 0
    let failed = 0
    let streak = 0
    let aborted = false

    const worker = async (): Promise<void> => {
        while (!aborted && cursor < targets.length) {
            const target = targets[cursor++]
            if (!target?.id) continue
            const result = await probeItemMedia(target.id)
            if (!result.probed) {
                failed += 1
                streak += 1
                if (streak >= FAIL_BREAKER) aborted = true
                continue
            }
            streak = 0
            done += 1
        }
    }

    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker))
    return { scanned: targets.length, done, failed, remaining: countItemsNeedingFiles(), aborted }
}
