/** 文件名替换规则：加载 / 保存。 */
import { globalState } from '../../libs/globalState.ts'
import { loadFilenameRules as read } from '../../config/store.ts'
import { writeSetting } from '../../db/settings.ts'

/** 从磁盘加载文件名替换规则。 */
export function loadFilenameRules() {
    const config = read()
    globalState.filenameReplaceRules = Array.isArray(config) ? config : []
    return globalState.filenameReplaceRules
}

/** 保存文件名替换规则并同步内存。 */
export function saveFilenameRules(list = globalState.filenameReplaceRules) {
    writeSetting('filenameReplaceRules', list)
    globalState.filenameReplaceRules = list
}
