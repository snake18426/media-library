/** 清空刮削日志。 */
import { clearScrapeLogs } from '../../service/scrapeLog.ts'

export default defineEventHandler(() => {
    clearScrapeLogs()
    return { msg: '日志已清空' }
})
