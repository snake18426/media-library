/** 刮削 · 封面处理：人脸裁剪与竖版海报参数。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('covers'))
