/** 返回可用数据源，并标注是否已配置站点地址。 */
import { dataSourceRegistry } from '../service/datasources/registry.ts'
import { globalState } from '../libs/globalState.ts'

export default defineEventHandler(() => {
    const construct = (isUncensored: boolean): DataSourceInfo[] =>
        (Object.entries(dataSourceRegistry) as [SiteKey, DataSourceEntry][])
            .filter(([, config]) => (isUncensored ? config.supportsUncensored : config.supportsCensored))
            .sort((a, b) => a[1].priority - b[1].priority)
            .map(([name]) => ({
                name: name,
                configured: Boolean(globalState.scrapeSettings[name])
            }))
    return {
        censored: construct(false),
        uncensored: construct(true)
    }
})
