/** 重命名：只接受本页字段（命名模板、删除源目录）。「按有码无码分目录」已废弃。 */
import { settingsWriteHandler } from '../../service/settings/handlers.ts'

export default defineEventHandler(settingsWriteHandler('rename'))
