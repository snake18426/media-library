/** 播放设置：转码、画质、并发，外加编码器探测结果（本页要显示）。 */
import { settingsReadHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsReadHandler('playback'))
