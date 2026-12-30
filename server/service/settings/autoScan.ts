/** 定时扫描设置：读写 settings 表，校验逻辑见 autoScanRules。 */
import { globalState } from '../../libs/globalState.ts'
import { loadAutoScanSettings as read, saveAutoScanSettings as write } from '../../config/store.ts'
import { normalizeAutoScanSettings } from './autoScanRules.ts'

export { normalizeAutoScanSettings } from './autoScanRules.ts'

export function loadAutoScanSettings(): AutoScanSettings {
    globalState.autoScanSettings = normalizeAutoScanSettings(read())
    return globalState.autoScanSettings
}

export function saveAutoScanSettings(input: unknown): AutoScanSettings {
    const merged = normalizeAutoScanSettings(input, globalState.autoScanSettings)
    write(merged)
    globalState.autoScanSettings = merged
    return merged
}
