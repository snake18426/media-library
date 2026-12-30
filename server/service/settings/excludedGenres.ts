/** 过滤类别：加载 / 保存并维护精确 / 模糊匹配缓存。 */
import { globalState } from '../../libs/globalState.ts'
import { loadExcludedGenres as read } from '../../config/store.ts'
import { writeSetting } from '../../db/settings.ts'
import { traditionalToSimplified } from '../../libs/chineseConvert.ts'

/** 从磁盘加载排除类别，并刷新精确 / 模糊匹配缓存。 */
export function loadExcludedGenres() {
    const config = read()
    const list = Array.isArray(config) ? config.map((_) => traditionalToSimplified(_)) : []
    globalState.excludedGenres = list
    globalState.excludedGenresExact = list.filter((_) => !_.includes('*'))
    globalState.excludedGenresFuzzy = list.filter((_) => _.includes('*')).map((_) => _.replace('*', ''))
    return list
}

/** 保存排除类别（转简体后落盘），并同步内存缓存。 */
export function saveExcludedGenres(list = globalState.excludedGenres || []) {
    const simplify = list.map((_) => traditionalToSimplified(_))
    writeSetting('excludedGenres', simplify)
    globalState.excludedGenres = simplify
    globalState.excludedGenresExact = simplify.filter((_) => !_.includes('*'))
    globalState.excludedGenresFuzzy = simplify.filter((_) => _.includes('*')).map((_) => _.replace('*', ''))
}
