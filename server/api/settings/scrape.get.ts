/** 扫描选项：扫描范围过滤 + 排除类别 / 无码番号 / 文件名替换三条规则。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('scrape'))
