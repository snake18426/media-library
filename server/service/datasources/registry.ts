import AVMOO from './AVMOO/index.ts'
import AVSOX from './AVSOX/index.ts'
import JAVDB from './JAVDB/index.ts'
import JAVBUS from './JAVBUS/index.ts'
import JAVRATE from './JAVRATE/index.ts'
import JAVLIBRARY from './JAVLIBRARY/index.ts'
import GGJAV from './GGJAV/index.ts'
import MMTV from './7MMTV/index.ts'
import AIRAVMN from './AIRAVMN/index.ts'
import JAVMENU from './JAVMENU/index.ts'

// 单一数据源注册表：新增站点只需在此登记，无需改采集代码。
// priority 越小越优先（多源合并时同名字段取更靠前来源）。
export const dataSourceRegistry: Record<SiteKey, DataSourceEntry> = {
    AVMOO: { fetch: AVMOO, supportsCensored: true, supportsUncensored: false, priority: 30 },
    AVSOX: { fetch: AVSOX, supportsCensored: false, supportsUncensored: true, priority: 20 },
    JAVDB: { fetch: JAVDB, supportsCensored: true, supportsUncensored: true, priority: 10 },
    JAVBUS: { fetch: JAVBUS, supportsCensored: true, supportsUncensored: true, priority: 11 },
    JAVRATE: { fetch: JAVRATE, supportsCensored: true, supportsUncensored: true, priority: 40 },
    JAVLIBRARY: { fetch: JAVLIBRARY, supportsCensored: true, supportsUncensored: false, priority: 50 },
    GGJAV: { fetch: GGJAV, supportsCensored: true, supportsUncensored: true, priority: 60 },
    '7MMTV': { fetch: MMTV, supportsCensored: true, supportsUncensored: true, priority: 61 },
    AIRAVMN: { fetch: AIRAVMN, supportsCensored: true, supportsUncensored: true, priority: 62 },
    JAVMENU: { fetch: JAVMENU, supportsCensored: true, supportsUncensored: true, priority: 63 }
}

export function availableSources(isUncensored: boolean): SiteKey[] {
    return (Object.entries(dataSourceRegistry) as [SiteKey, DataSourceEntry][])
        .filter(([, config]) => (isUncensored ? config.supportsUncensored : config.supportsCensored))
        .sort((a, b) => a[1].priority - b[1].priority)
        .map(([name]) => name)
}

export const defaultCensoredPriority = availableSources(false)
export const defaultUncensoredPriority = availableSources(true)
