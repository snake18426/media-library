/** 设置存取：全部落到 SQLite 的 settings 表，一行一个配置节（JSON 值）。 */
import { getDb } from './index.ts'

export type SettingKey =
    | 'scrape'
    | 'playback'
    | 'autoScan'
    | 'appearance'
    | 'site'
    | 'excludedGenres'
    | 'uncensoredCodePatterns'
    | 'filenameReplaceRules'
    | 'profile'
    | 'homeDailyPicks'

/** 读取一节设置；不存在或内容损坏时返回默认值的深拷贝 */
export function readSetting<T>(key: SettingKey, fallback: T): T {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
    if (!row) return structuredClone(fallback)
    try {
        return JSON.parse(row.value) as T
    } catch {
        console.warn(`[db] 设置 ${key} 解析失败，使用默认值`)
        return structuredClone(fallback)
    }
}

/** 该配置节是否已经写过（用于区分「首次安装」与「用户清空」） */
export function hasSetting(key: SettingKey): boolean {
    return Boolean(getDb().prepare('SELECT 1 FROM settings WHERE key = ?').get(key))
}

/** 写入一节设置（整体覆盖） */
export function writeSetting(key: SettingKey, value: unknown): void {
    getDb()
        .prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
        .run(key, JSON.stringify(value), Date.now())
}

/** 仅在缺失时写入，用于种子数据与旧配置导入 */
export function ensureSetting(key: SettingKey, value: unknown): void {
    if (hasSetting(key)) return
    writeSetting(key, value)
}
