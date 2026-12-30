/** 整理任务：参数持久化后可按 type+params 重建执行器，重启也能重试。 */
import { scrape } from '../scrape/index.ts'
import type { TaskExecutor } from './index.ts'

export interface ScrapeJobParams {
    list: string[]
    /** 整理落地根目录（目标媒体库目录） */
    folder: string
    censoredSource: string
    uncensoredSource: string
    deleteSourceFolder: boolean
    forceRescrape?: boolean
    enableFaceCrop?: boolean
    faceConfidence?: number
    /** pending = 从待整理入库；organized / library = 重新刮削（不移动文件） */
    source?: 'pending' | 'organized' | 'library'
}

export function createScrapeJob(params: ScrapeJobParams): TaskExecutor {
    return async (task, updateProgress) => {
        const stats = await scrape(
            {
                list: params.list,
                censoredSource: params.censoredSource,
                uncensoredSource: params.uncensoredSource,
                deleteSourceFolder: params.deleteSourceFolder,
                targetFolder: params.folder,
                forceRescrape: params.forceRescrape,
                enableFaceCrop: Boolean(params.enableFaceCrop),
                faceConfidence: params.faceConfidence ?? 20,
                source: params.source === 'library' ? 'library' : params.source === 'organized' ? 'organized' : 'pending'
            },
            updateProgress,
            task.id
        )
        task.stats = stats
    }
}
