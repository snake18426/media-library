/** 刮削 · 封面处理：只接受本页字段（人脸裁剪参数）。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('covers'))
