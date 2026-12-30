/**
 * 设置接口的读写 handler 工厂。
 * 每个 /api/settings/{section} 只负责一行装配，分区逻辑都在 sections.ts 里。
 */
import type { EventHandler, H3Event } from 'h3'
import type { SettingsSection } from './sections.ts'
import { readSettingsSection, writeSettingsSection } from './sections.ts'

/** GET /api/settings/{section}：只回这个分区的键 */
export const settingsReadHandler = (section: SettingsSection): EventHandler => (event: H3Event) => {
    // ?refreshEncoders=1：播放页点了「重新检测」，清掉缓存重跑试编码（其它分区没有探测）
    const { refreshEncoders } = getQuery(event)
    return readSettingsSection(section, { refreshEncoders: Boolean(refreshEncoders) })
}

/** POST /api/settings/{section}：只写这个分区的键 */
export const settingsWriteHandler = (section: SettingsSection): EventHandler => async (event: H3Event) => {
    try {
        const body = ((await readBody(event)) || {}) as Record<string, unknown>
        writeSettingsSection(section, body)
        return { msg: '设置已保存' }
    } catch (err) {
        setResponseStatus(event, 400)
        return { error: true, msg: (err as Error).message || '保存失败' }
    }
}
