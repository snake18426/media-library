/** 多源抓取：有码 / 无码的源顺序与字段来源。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('multi'))
