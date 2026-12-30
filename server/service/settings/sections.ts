/**
 * 设置分区：一个设置页 = 一个接口 = 一组字段。
 *
 * 以前所有页面共用一个 /api/settings：GET 返回全部配置，POST 接受全部配置。
 * 好处是省事，坏处是三件事——打开任意一页都要拉全量、保存时把别页字段一起提交、
 * 任何一页加字段都得改同一个文件。这里按页面拆开，读只回自己的键，写只碰自己的键。
 */
import { globalState } from '../../libs/globalState.ts'
import { EDITABLE_SCRAPE_FIELDS } from '../../config/defaults.ts'
import { normalizeFieldSources, pickSettings, SCRAPE_BASIC_FIELDS, SCRAPE_COLLECT_FIELDS, SCRAPE_COVER_FIELDS, SCRAPE_MULTI_FIELDS, SCRAPE_RENAME_FIELDS, SCRAPE_SOURCE_FIELDS } from '../../../types.ts'
import { detectEncoders, resetEncoderCache, resolveEncoder, resolveFfmpeg, transcodeAvailable } from '../../libs/ffmpeg.ts'
import {
    saveAppearanceSettings,
    saveAutoScanSettings,
    saveExcludedGenres,
    saveFilenameRules,
    savePlaybackSettings,
    saveScrapeSettings,
    saveSiteSettings,
    saveUncensoredRules
} from './index.ts'

/** 设置页与接口一一对应：/api/settings/{section} */
export type SettingsSection = 'scrape' | 'sources' | 'collect' | 'multi' | 'rename' | 'covers' | 'library' | 'playback' | 'appearance'

export const SETTINGS_SECTIONS: SettingsSection[] = ['scrape', 'sources', 'collect', 'multi', 'rename', 'covers', 'library', 'playback', 'appearance']

/** 只取指定字段，返回可直接给前端的浅对象 */
const pickScrape = (fields: readonly (keyof ScrapeSettings)[]): Partial<ScrapeSettings> => pickSettings(globalState.scrapeSettings, fields)

/**
 * 读一个分区。
 * playback 额外带编码器探测结果（每页只认领自己要用的运行时信息）。
 */
export function readSettingsSection(section: SettingsSection, options: { refreshEncoders?: boolean } = {}): Record<string, unknown> {
    switch (section) {
        case 'scrape':
            // 三条过滤规则并进扫描选项：它们决定「哪些文件会被扫进来」
            return {
                scrapeSettings: pickScrape(SCRAPE_BASIC_FIELDS),
                excludedGenres: [...(globalState.excludedGenres || [])],
                uncensoredCodePatterns: [...globalState.uncensoredCodePatterns],
                filenameReplaceRules: [...globalState.filenameReplaceRules]
            }
        case 'sources':
            return { scrapeSettings: pickScrape(SCRAPE_SOURCE_FIELDS) }
        case 'collect':
            // 采集选项：请求标识与各站 Cookie
            return { scrapeSettings: pickScrape(SCRAPE_COLLECT_FIELDS) }
        case 'multi':
            // 多源抓取：有码 / 无码的源顺序与字段来源
            return { scrapeSettings: { ...pickScrape(SCRAPE_MULTI_FIELDS), fieldSources: normalizeFieldSources(globalState.scrapeSettings.fieldSources) } }
        case 'rename':
            return { scrapeSettings: pickScrape(SCRAPE_RENAME_FIELDS) }
        case 'covers':
            return { scrapeSettings: pickScrape(SCRAPE_COVER_FIELDS) }
        case 'library':
            // 库目录由每条 library.folder 自己管，这里只剩定时扫描需要读写
            return { autoScanSettings: { ...globalState.autoScanSettings } }
        case 'playback': {
            const resolved = resolveEncoder(globalState.playbackSettings.encoder)
            // 点「重新检测」时连 ffmpeg 的编码器列表一起重读（可能刚换了二进制）
            if (options.refreshEncoders) resetEncoderCache()
            return {
                playbackSettings: { ...globalState.playbackSettings },
                // 运行时能力：界面据此提示转码是否可用、用的哪个二进制
                transcodeAvailable: transcodeAvailable(),
                ffmpegPath: resolveFfmpeg() || '',
                encoders: detectEncoders(),
                encoderInUse: resolved.id
            }
        }
        case 'appearance':
            return { site: { ...globalState.site }, appearance: { ...globalState.appearance } }
        default:
            throw new Error(`未知的设置分区：${String(section)}`)
    }
}

const toArray = (value: unknown, fieldName: string): string[] | undefined => {
    if (value === undefined) return undefined
    if (!Array.isArray(value)) throw new Error(`${fieldName} 必须是数组`)
    return value.map(String)
}

/**
 * 从请求体里挑出某个分区的字段：只认白名单，别页的键一律忽略。
 * 这样即使前端误传整份配置，也不会顺手改掉别的页面。
 */
const scrapePatch = (body: Record<string, unknown>, fields: readonly (keyof ScrapeSettings)[]): Partial<ScrapeSettings> | undefined => {
    const source = body.scrapeSettings
    if (!source || typeof source !== 'object') return undefined
    const patch: Partial<ScrapeSettings> = {}
    for (const field of fields) {
        if (field in (source as Record<string, unknown>)) Object.assign(patch, { [field]: (source as Record<string, unknown>)[field] })
    }
    // 白名单兜底：分区字段必须是可编辑字段的子集
    if (!fields.every((field) => EDITABLE_SCRAPE_FIELDS.includes(field))) {
        throw new Error('设置分区包含了不可编辑的字段')
    }
    return patch
}

/** 写一个分区：调用方只提交自己那页的键，服务端按字段合并 */
export function writeSettingsSection(section: SettingsSection, body: Record<string, unknown>): void {
    switch (section) {
        case 'scrape':
        case 'sources':
        case 'collect':
        case 'multi':
        case 'rename':
        case 'covers': {
            const fields =
                section === 'scrape'
                    ? SCRAPE_BASIC_FIELDS
                    : section === 'sources'
                      ? SCRAPE_SOURCE_FIELDS
                      : section === 'collect'
                        ? SCRAPE_COLLECT_FIELDS
                        : section === 'multi'
                          ? SCRAPE_MULTI_FIELDS
                          : section === 'rename'
                            ? SCRAPE_RENAME_FIELDS
                            : SCRAPE_COVER_FIELDS
            const patch = scrapePatch(body, fields)
            // 字段来源在服务端统一做结构归一（兼容旧扁平结构和非法值）
            if (section === 'multi' && patch && 'fieldSources' in patch) patch.fieldSources = normalizeFieldSources(patch.fieldSources)
            /*
             * 删除原始文件夹依赖「按模板重命名」：文件不搬走就删原目录等于删片源，
             * 所以关掉重命名时把这个值一并收口，免得前端某处漏传或旧配置遗留。
             */
            if (section === 'rename' && patch && patch.applyFolderRename === false) patch.deleteSourceFolder = false
            // 合并进现值：本分区没提交的字段（别的页管的）原样保留
            if (patch) saveScrapeSettings({ ...globalState.scrapeSettings, ...patch })
            // 扫描选项页同时带三条规则
            if (section === 'scrape') {
                const genres = toArray(body.excludedGenres, '要排除的类别列表')
                const codes = toArray(body.uncensoredCodePatterns, '无码片番号匹配列表')
                const replaces = toArray(body.filenameReplaceRules, '文件名替换规则列表')
                if (genres) saveExcludedGenres(genres)
                if (codes) saveUncensoredRules(codes)
                if (replaces) saveFilenameRules(replaces)
            }
            return
        }
        case 'library': {
            if (body.autoScanSettings && typeof body.autoScanSettings === 'object') {
                saveAutoScanSettings(body.autoScanSettings as AutoScanSettings)
            }
            return
        }
        case 'playback': {
            // 归一化在 service 里做：画质只接受 high / medium / low，编码器要能被解析
            if (body.playbackSettings && typeof body.playbackSettings === 'object') {
                savePlaybackSettings(body.playbackSettings as PlaybackSettings)
            }
            return
        }
        case 'appearance': {
            if (body.site && typeof body.site === 'object') {
                const name = String((body.site as typeof globalState.site).name || '').trim().slice(0, 40)
                const captchaEnabled = Boolean((body.site as typeof globalState.site).captchaEnabled)
                const next: typeof globalState.site = { name: name || '媒体库', captchaEnabled }
                globalState.site = next
                saveSiteSettings(next)
            }
            if (body.appearance && typeof body.appearance === 'object') {
                // 只接受三个合法值，避免把脏数据写进设置表
                const theme = (body.appearance as typeof globalState.appearance).theme
                const next = { theme: theme === 'light' || theme === 'dark' ? theme : 'system' } as typeof globalState.appearance
                globalState.appearance = next
                saveAppearanceSettings(next)
            }
            return
        }
        default:
            throw new Error(`未知的设置分区：${String(section)}`)
    }
}
