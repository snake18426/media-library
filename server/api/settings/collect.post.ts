/** 采集选项：只接受本页字段（UA / 多源顺序 / 字段来源）。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('collect'))
