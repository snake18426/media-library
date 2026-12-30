/** 任务执行器注册表：按 type + params 重建，重启后恢复的任务也能重试。 */
import { createScanAllJob, createScanJob, type ScanJobParams } from './scan.ts'
import type { ScanOptions } from '../../../types.ts'
import { createScrapeJob, type ScrapeJobParams } from './scrape.ts'
import { createActorRefreshJob } from './actor.ts'
import { createIntegrityJob } from './integrity.ts'

export type TaskExecutor = (task: TaskRecord, updateProgress: ProgressUpdater) => Promise<void>

export interface ScanJobConfig {
    libraryId: number
    folder: string
}

/** 从 params 里安全读取字段，缺字段时返回 null（由调用方报「任务参数不完整」） */
const readScanParams = (params: Record<string, unknown>): ScanJobParams | null => {
    const libraryId = Number(params.libraryId)
    const folder = typeof params.folder === 'string' ? params.folder : ''
    if (!Number.isFinite(libraryId) || !folder) return null
    // 库类型不再参与落桶判断：桶一律按每部片自己的编码判定
    const raw = (params.options || {}) as Record<string, unknown>
    const options: Partial<ScanOptions> = {}
    if (typeof raw.minVideoSizeMB === 'number') options.minVideoSizeMB = raw.minVideoSizeMB
    if (typeof raw.skipVideosWithNfo === 'boolean') options.skipVideosWithNfo = raw.skipVideosWithNfo
    if (typeof raw.includeIncompleteImages === 'boolean') options.includeIncompleteImages = raw.includeIncompleteImages
    return { libraryId, folder, options: Object.keys(options).length ? options : undefined }
}

const readScrapeParams = (params: Record<string, unknown>): ScrapeJobParams | null => {
    const list = Array.isArray(params.list) ? params.list.map(String).filter(Boolean) : []
    const censoredSource = typeof params.censoredSource === 'string' ? params.censoredSource : ''
    const uncensoredSource = typeof params.uncensoredSource === 'string' ? params.uncensoredSource : ''
    const folder = typeof params.folder === 'string' ? params.folder : ''
    // 待整理 / 已整理都要把文件落到目标库目录，缺 folder 就没法重建
    const needsFolder = params.source !== 'library'
    if (!list.length || !censoredSource || !uncensoredSource) return null
    if (needsFolder && !folder) return null
    return {
        list,
        folder,
        censoredSource,
        uncensoredSource,
        deleteSourceFolder: Boolean(params.deleteSourceFolder),
        forceRescrape: Boolean(params.forceRescrape),
        enableFaceCrop: Boolean(params.enableFaceCrop),
        faceConfidence: Number(params.faceConfidence) || 20,
        source: params.source === 'library' ? 'library' : params.source === 'organized' ? 'organized' : 'pending'
    }
}

/** 按任务类型创建执行器；参数不完整返回 null */
export function resolveExecutor(type: TaskRecord['type'], params: Record<string, unknown>): TaskExecutor | null {
    if (type === 'scan') {
        // 老任务里的 mode=pending 也按库扫描处理：扫描即入库，没有单独的待整理阶段
        if (params.mode === 'pending') {
            const config = readScanParams(params)
            return config ? createScanJob(config) : null
        }
        // 定时扫描：一次任务串起多个库
        if (params.mode === 'all') {
            const libraryIds = Array.isArray(params.libraryIds) ? params.libraryIds.map(Number).filter((id) => Number.isFinite(id) && id > 0) : []
            return createScanAllJob({ libraryIds })
        }
        const config = readScanParams(params)
        return config ? createScanJob(config) : null
    }
    if (type === 'actor') {
        const ids = Array.isArray(params.ids) ? params.ids.map(Number).filter((id) => Number.isFinite(id) && id > 0) : []
        const mode = params.mode === 'all' ? 'all' : 'missing'
        if (!ids.length && mode !== 'all' && mode !== 'missing') return null
        return createActorRefreshJob({ mode, ids, limit: Number(params.limit) || undefined })
    }
    if (type === 'integrity') {
        return createIntegrityJob()
    }
    const config = readScrapeParams(params)
    return config ? createScrapeJob(config) : null
}

/** 任务参数是否足够重建执行器（前端可据此提示「需重新发起」） */
export const canRebuildExecutor = (task: TaskRecord): boolean => Boolean(resolveExecutor(task.type, task.params))
