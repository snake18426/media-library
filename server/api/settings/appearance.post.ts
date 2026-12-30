/** 站点与外观：只接受站点名称、验证码开关、主题。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('appearance'))
