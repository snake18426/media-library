/** 媒体库设置：库目录（已归档文件的落地位置）与定时扫描。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('library'))
