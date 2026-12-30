/** 定时扫描设置的纯校验函数：不依赖数据库，便于单测。 */
import { DEFAULT_AUTO_SCAN_SETTINGS } from '../../config/defaults.ts'

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/** 时间必须是 HH:mm，库 id 去重且只留正整数，空数组表示全部库 */
export function normalizeAutoScanSettings(input: unknown, fallback: AutoScanSettings = DEFAULT_AUTO_SCAN_SETTINGS): AutoScanSettings {
    const value = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
    const time = typeof value.time === 'string' && TIME_PATTERN.test(value.time) ? value.time : fallback.time
    const libraryIds = Array.isArray(value.libraryIds) ? [...new Set(value.libraryIds.map(Number).filter((id) => Number.isFinite(id) && id > 0))] : fallback.libraryIds
    return {
        enabled: typeof value.enabled === 'boolean' ? value.enabled : fallback.enabled,
        time,
        libraryIds
    }
}
