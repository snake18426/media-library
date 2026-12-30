/** 刮削 · 数据源：只接受站点地址。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('sources'))
