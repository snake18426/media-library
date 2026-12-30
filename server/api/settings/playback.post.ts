/** 播放设置：只接受播放参数（编码器探测结果由 GET 返回，不落盘）。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('playback'))
