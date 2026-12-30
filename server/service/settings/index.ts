/** 设置服务统一出口。 */
export { loadScrapeSettings, saveScrapeSettings } from '../settings/scrape.ts'
export { loadPlaybackSettings, savePlaybackSettings, normalizePlaybackSettings } from '../settings/playback.ts'
export { loadAppearanceSettings, saveAppearanceSettings, loadSiteSettings, saveSiteSettings } from '../../config/store.ts'
export { loadAutoScanSettings, saveAutoScanSettings, normalizeAutoScanSettings } from '../settings/autoScan.ts'
export { loadExcludedGenres, saveExcludedGenres } from '../settings/excludedGenres.ts'
export { loadUncensoredRules, saveUncensoredRules } from '../settings/uncensoredRules.ts'
export { loadFilenameRules, saveFilenameRules } from '../settings/filenameRules.ts'
