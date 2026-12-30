/**
 * 批量更新演员资料任务。
 *
 * 为什么做成任务而不是在演员页一个个点：
 * 库里几百位演员，缺资料的补齐是个长活儿；做成任务可以看进度、可重试、可随时离开页面。
 *
 * 策略：**有歧义的一律跳过，不阻塞、不写库**。
 * 抓到的可能是另一个同名演员时，硬写只会污染档案；跳过的那几条记进 stats.skippedItems，
 * 用户事后在任务详情里能看到「谁被跳过、为什么」，再回到演员页手动确认。
 */
import { listActorRows, isActorRich } from '../../db/actors.ts'
import { enrichActorForJob } from '../actor/enrich.ts'
import { logTask } from '../taskContext.ts'
export interface ActorRefreshParams {
    /** missing = 只补缺资料的；all = 全部有档案的演员 */
    mode: 'missing' | 'all'
    /** 指定要更新的演员 id（给了就忽略 mode） */
    ids?: number[]
    /** 最多处理多少位；不传 / 0 = 有多少补多少（可中途停止） */
    limit?: number
}

const MAX_SKIPPED_DETAIL = 50

/** 跳过明细最多存 50 条，够用户判断了，也避免 stats JSON 无限膨胀 */
export function createActorRefreshJob(params: ActorRefreshParams) {
    return async (task: TaskRecord, updateProgress: ProgressUpdater): Promise<void> => {
        // 0 / 不传 = 不设上限：一次点到没有为止，中途可以点「停止」
        const limit = params.limit && params.limit > 0 ? Math.min(params.limit, 2000) : 2000
        const targets = (() => {
            if (params.ids?.length) {
                const map = new Map(listActorRows().map((row) => [row.id, row]))
                return params.ids.map((id) => map.get(id)).filter((row): row is NonNullable<typeof row> => Boolean(row))
            }
            const pool = listActorRows()
            const wanted = params.mode === 'all' ? pool : pool.filter((row) => !isActorRich(row))
            // 空档案里也有一堆是扫描带进来的名字，优先补这些；再按 id 稳定排序保证可重试
            return wanted.sort((a, b) => Number(isActorRich(a)) - Number(isActorRich(b)) || a.id - b.id)
        })().slice(0, limit)

        if (!targets.length) throw new Error('没有需要更新的演员（可能都已补全）')

        logTask('info', '演员', `开始更新 ${targets.length} 位演员（${params.mode === 'all' ? '全部' : '只补缺资料的'}）`)
        const stats = { total: targets.length, success: 0, failure: 0, skipped: 0, skippedItems: [] as { id: number; name: string; reason: string }[] }
        let processed = 0
        /** 第一位失败的原因：整批全失败时用它当任务错误，行上就不会显示「成功」 */
        let firstFailure = ''

        for (const actor of targets) {
            // 用户点了停止：处理完手上这一位就退，已写库的保留
            if (task._cancelRequested) break
            updateProgress(`更新「${actor.name}」`, Math.round((processed / targets.length) * 100))
            const outcome = await enrichActorForJob(actor.id)
            if (outcome.status === 'applied') {
                stats.success += 1
                logTask('info', '演员', `已更新「${actor.name}」`)
            } else if (outcome.status === 'skipped') {
                stats.skipped += 1
                if (stats.skippedItems.length < MAX_SKIPPED_DETAIL) {
                    stats.skippedItems.push({ id: actor.id, name: actor.name, reason: outcome.reason || '需要确认' })
                }
                logTask('warn', '演员', `跳过「${actor.name}」：${outcome.reason || '需要确认'}`)
            } else {
                stats.failure += 1
                firstFailure ||= `${actor.name}：${outcome.reason || '未知原因'}`
                logTask('error', '演员', `更新失败「${actor.name}」：${outcome.reason || '未知原因'}`)
            }

            processed += 1
            // 每处理完一位就落一次 stats，任务详情实时能看到跳过名单
            task.stats = stats
            updateProgress(`已处理 ${processed}/${targets.length}`, Math.round((processed / targets.length) * 100))
            // 串行 + 轻微间隔：一次任务几百个请求，别把站点打得像爬虫
            await new Promise((resolve) => setTimeout(resolve, 300))
        }

        task.stats = stats
        logTask('info', '演员', `完成：成功 ${stats.success} · 跳过 ${stats.skipped} · 失败 ${stats.failure}`)
        /*
         * 一位都没成功时把任务判为失败：否则行上写着「成功」、统计却是 0/1 · 失败 1，
         * 用户得点进日志才知道全是失败。部分成功仍算成功，失败明细在日志里。
         */
        if (!stats.success && !stats.skipped && stats.failure) {
            throw new Error(`没有一位更新成功（共 ${stats.failure} 位失败）：${firstFailure}`)
        }
    }
}
