/** 配置读写：持久化在 SQLite 的 settings 表，旧 JSON 仅由 seed 一次性导入。 */
import { readSetting, writeSetting } from '../db/settings.ts'
import type { AppearanceSettings, SiteSettings } from '../../types.ts'
import { normalizeFieldSources } from '../../types.ts'
import {
    DEFAULT_SCRAPE_SETTINGS,
    DEFAULT_PLAYBACK_SETTINGS,
    DEFAULT_APPEARANCE_SETTINGS,
    DEFAULT_SITE_SETTINGS,
    DEFAULT_AUTO_SCAN_SETTINGS,
    DEFAULT_EXCLUDED_GENRES,
    DEFAULT_UNCENSORED_RULES,
    DEFAULT_FILENAME_RULES
} from './defaults.ts'

/** 读刮削设置：旧版扁平 fieldSources 在这里统一迁移成有码/无码分开的结构 */
export const loadScrapeSettings = (): ScrapeSettings => {
    const merged = { ...DEFAULT_SCRAPE_SETTINGS, ...readSetting<Partial<ScrapeSettings>>('scrape', {}) }
    merged.fieldSources = normalizeFieldSources(merged.fieldSources)
    return merged
}
export const saveScrapeSettings = (settings: ScrapeSettings): void => writeSetting('scrape', settings)

export const loadPlaybackSettings = (): PlaybackSettings => ({ ...DEFAULT_PLAYBACK_SETTINGS, ...readSetting<Partial<PlaybackSettings>>('playback', {}) })
export const savePlaybackSettings = (settings: PlaybackSettings): void => writeSetting('playback', settings)

export const loadAutoScanSettings = (): AutoScanSettings => ({ ...DEFAULT_AUTO_SCAN_SETTINGS, ...readSetting<Partial<AutoScanSettings>>('autoScan', {}) })
export const loadAppearanceSettings = (): AppearanceSettings => ({ ...DEFAULT_APPEARANCE_SETTINGS, ...readSetting<Partial<AppearanceSettings>>('appearance', {}) })
export const saveAppearanceSettings = (settings: AppearanceSettings): void => writeSetting('appearance', settings)
export const loadSiteSettings = (): SiteSettings => ({ ...DEFAULT_SITE_SETTINGS, ...readSetting<Partial<SiteSettings>>('site', {}) })
export const saveSiteSettings = (settings: SiteSettings): void => writeSetting('site', settings)
export const saveAutoScanSettings = (settings: AutoScanSettings): void => writeSetting('autoScan', settings)

export const loadExcludedGenres = (): string[] => readSetting<string[]>('excludedGenres', DEFAULT_EXCLUDED_GENRES)
export const saveExcludedGenres = (genres: string[]): void => writeSetting('excludedGenres', genres)

export const loadUncensoredRules = (): string[] => readSetting<string[]>('uncensoredCodePatterns', DEFAULT_UNCENSORED_RULES)
export const saveUncensoredRules = (rules: string[]): void => writeSetting('uncensoredCodePatterns', rules)

export const loadFilenameRules = (): string[] => readSetting<string[]>('filenameReplaceRules', DEFAULT_FILENAME_RULES)
export const saveFilenameRules = (rules: string[]): void => writeSetting('filenameReplaceRules', rules)
