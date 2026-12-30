/** 扫描选项：只接受本页字段（扫描范围过滤与三条规则）。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('scrape'))
