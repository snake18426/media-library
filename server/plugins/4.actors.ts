/** 启动时补齐存量演员档案：老的条目在扫描前也应该有 id，演员页才不会空。 */
import { backfillActors, mergeDuplicateActors } from '../db/actors.ts'

export default defineNitroPlugin(async () => {
    try {
        const count = backfillActors()
        if (count) console.info(`[actors] 已补齐 ${count} 条存量演员档案`)

        // 别名指向的「另一条档案」必须并掉，否则同一个人会在列表里出现两次
        const result = await mergeDuplicateActors()
        if (result.merged) console.info(`[actors] 合并重复演员 ${result.merged} 条：${result.names.join('、')}`)
    } catch (err) {
        console.warn(`[actors] 补齐演员档案失败：${err instanceof Error ? err.message : err}`)
    }
})
