/** 媒体库统计快照：格式 / 分辨率 / 体积 / 库分布 / 标签 Top。 */
import { buildStats } from '../db/stats.ts'

export default defineEventHandler(() => buildStats())
