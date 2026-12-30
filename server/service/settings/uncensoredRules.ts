/** 无码番号规则：加载 / 保存。 */
import { globalState } from '../../libs/globalState.ts'
import { loadUncensoredRules as read } from '../../config/store.ts'
import { writeSetting } from '../../db/settings.ts'

/** 从磁盘加载无码番号规则。 */
export function loadUncensoredRules() {
    const config = read()
    globalState.uncensoredCodePatterns = Array.isArray(config) ? config : []
    return globalState.uncensoredCodePatterns
}

/** 保存无码番号规则并同步内存。 */
export function saveUncensoredRules(list = globalState.uncensoredCodePatterns) {
    writeSetting('uncensoredCodePatterns', list)
    globalState.uncensoredCodePatterns = list
}
