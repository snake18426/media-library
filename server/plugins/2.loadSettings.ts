/** 启动初始化：建库建表、导入旧配置、加载设置、回填列表、初始化认证、恢复任务队列。 */
import { globalState } from '../libs/globalState.ts'
import { initDb } from '../db/index.ts'
import { countItems, loadMovies } from '../db/items.ts'
import { loadScrapeSettings, loadPlaybackSettings, loadAppearanceSettings, loadSiteSettings, loadExcludedGenres, loadUncensoredRules, loadFilenameRules } from '../config/store.ts'
import { loadAutoScanSettings } from '../service/settings/autoScan.ts'
import { initAuth } from '../utils/auth.ts'
import { restoreTasks } from '../service/taskQueue.ts'
import { importLegacyScrapeLogs } from '../service/scrapeLog.ts'

export default defineNitroPlugin(() => {
    // 1) 数据库：建表 + 首次导入旧 JSON + 种子库
    initDb()
    importLegacyScrapeLogs()

    // 2) 设置全部来自 settings 表（磁盘上不再有 JSON 配置）
    globalState.scrapeSettings = { ...globalState.scrapeSettings, ...loadScrapeSettings() }
    globalState.playbackSettings = { ...globalState.playbackSettings, ...loadPlaybackSettings() }
    globalState.autoScanSettings = loadAutoScanSettings()
    globalState.appearance = loadAppearanceSettings()
    globalState.site = loadSiteSettings()

    const deleteGenre = loadExcludedGenres()
    globalState.excludedGenres = deleteGenre
    globalState.excludedGenresExact = deleteGenre.filter((c) => !c.endsWith('*'))
    globalState.excludedGenresFuzzy = deleteGenre.filter((c) => c.endsWith('*')).map((c) => c.slice(0, -1))

    globalState.uncensoredCodePatterns = loadUncensoredRules()
    globalState.filenameReplaceRules = loadFilenameRules()

    // 3) 列表回填：重启后不必重新扫描
    globalState.movies = loadMovies()
    const stats = countItems()
    console.log(`[db] 已加载 ${stats.total} 部影片（已整理 ${stats.organized}）`)

    initAuth()
    restoreTasks()
    console.log('[配置] 加载完成')
})
