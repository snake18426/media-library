/** 发起整理任务：校验选中项与数据源后进入单 worker 队列。 */
import { createTask } from '../../service/taskQueue.ts'
import { getLibrary } from '../../db/libraries.ts'

export default defineEventHandler(async (event) => {
    const scrapeOptions = (await readBody(event)) || {}
    if (!scrapeOptions.list?.length) return useErrorRes('没有选择文件，请先选择！')
    if (!scrapeOptions.censoredSource || !scrapeOptions.uncensoredSource) return useErrorRes('请先选择数据源！')

    const source = scrapeOptions.source === 'library' ? 'library' : scrapeOptions.source === 'organized' ? 'organized' : 'pending'
    // 待整理 / 已整理都要落盘到目标库目录；重新刮削库内影片才不需要
    const library = Number(scrapeOptions.libraryId) ? getLibrary(Number(scrapeOptions.libraryId)) : undefined
    if (source !== 'library' && !library) {
        setResponseStatus(event, 400)
        return useErrorRes('请先指定要整理到哪个媒体库')
    }

    const result = createTask('scrape', {
        list: scrapeOptions.list.map(String),
        folder: library?.folder || '',
        censoredSource: scrapeOptions.censoredSource,
        uncensoredSource: scrapeOptions.uncensoredSource,
        deleteSourceFolder: Boolean(scrapeOptions.deleteSourceFolder),
        forceRescrape: Boolean(scrapeOptions.forceRescrape),
        enableFaceCrop: Boolean(scrapeOptions.enableFaceCrop),
        faceConfidence: Number(scrapeOptions.faceConfidence) || 20,
        source,
        count: scrapeOptions.list.length
    })

    if (result.error) {
        setResponseStatus(event, 409)
        return useErrorRes(result.msg)
    }
    return { msg: '整理任务已创建', taskId: result.taskId }
})
