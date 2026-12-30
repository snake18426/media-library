/** 整理参数设置：仅持久化白名单字段。 */
import { globalState } from '../../libs/globalState.ts'
import { loadScrapeSettings as read, saveScrapeSettings as write } from '../../config/store.ts'
import { EDITABLE_SCRAPE_FIELDS } from '../../config/defaults.ts'

/** 从磁盘加载整理参数，并与内存中的运行时字段合并。 */
export function loadScrapeSettings(): ScrapeSettings {
    const config = read()
    globalState.scrapeSettings = { ...globalState.scrapeSettings, ...config }
    return globalState.scrapeSettings
}

/**
 * 保存整理参数：只持久化白名单字段。
 */
export function saveScrapeSettings(settings: ScrapeSettings = globalState.scrapeSettings): void {
    const pendingSave: Partial<ScrapeSettings> = {}
    for (const field of EDITABLE_SCRAPE_FIELDS) {
        if (field in settings) Object.assign(pendingSave, { [field]: settings[field] })
    }
    write(pendingSave as ScrapeSettings)
    globalState.scrapeSettings = { ...globalState.scrapeSettings, ...pendingSave }
}
