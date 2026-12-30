/** 保存整理参数（仅白名单字段落盘）。 */
import { saveScrapeSettings } from '../../service/settings/scrape.ts'
import { globalState } from '../../libs/globalState.ts'

export default defineEventHandler(async (event) => {
    try {
        const body = await readBody(event)
        if (!body) {
            return useErrorRes('无效参数')
        }
        globalState.scrapeSettings = { ...globalState.scrapeSettings, ...body }
        saveScrapeSettings()
        return useOkRes('保存成功！')
    } catch (err) {
        console.error(err)
        return useErrorRes('保存失败！')
    }
})
