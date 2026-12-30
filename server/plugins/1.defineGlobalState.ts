/** 确保全局状态在 Nitro 生命周期内单例可用。 */
import { globalState } from '../libs/globalState.ts'
import { DEFAULT_SCRAPE_SETTINGS, DEFAULT_EXCLUDED_GENRES, DEFAULT_UNCENSORED_RULES, DEFAULT_FILENAME_RULES } from '../config/defaults.ts'

// 兜底默认值：配置层会立刻用磁盘配置覆盖。保留此插件确保 store 永不为空。
export default defineNitroPlugin(() => {
    const app = globalState
    app.scrapeSettings = { ...DEFAULT_SCRAPE_SETTINGS }
    app.excludedGenres = [...DEFAULT_EXCLUDED_GENRES]
    app.uncensoredCodePatterns = [...DEFAULT_UNCENSORED_RULES]
    app.filenameReplaceRules = [...DEFAULT_FILENAME_RULES]
})
