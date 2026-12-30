/** 多源抓取：只接受有码 / 无码的源顺序与字段来源。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('multi'))
