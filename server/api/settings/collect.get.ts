/** 采集选项：请求标识（UA）、多源抓取顺序与字段来源。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('collect'))
