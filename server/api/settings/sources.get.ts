/** 刮削 · 数据源：只放各站点的地址。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('sources'))
