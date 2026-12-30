/** 站点与外观：站点名称、登录验证码、默认主题。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('appearance'))
