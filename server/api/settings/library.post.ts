/** 媒体库设置：只接受库目录与定时扫描（媒体库列表本身走 /api/libraries）。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('library'))
