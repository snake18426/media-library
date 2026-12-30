/** 重命名：目录命名模板与归档方式。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('rename'))
