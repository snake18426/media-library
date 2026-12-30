/** 扫描整理：扫描指定媒体库目录，找出还没归档的视频，结果落待整理。 */
import { globalState } from '../../libs/globalState.ts'
import { getLibrary } from '../../db/libraries.ts'
import { createTask } from '../../service/taskQueue.ts'

export default defineEventHandler(async (event) => {
    const body = ((await readBody(event)) || {}) as { libraryId?: number; options?: Record<string, unknown> }
    const libraryId = Number(body.libraryId) || 0
    const library = libraryId ? getLibrary(libraryId) : undefined
    if (!library) {
        setResponseStatus(event, 400)
        return useErrorRes('请先指定要整理的媒体库')
    }

    const scanOptions = { ...(body.options || {}) }
    scanOptions.uncensoredCodePatterns = globalState.uncensoredCodePatterns

    // 执行器由 params 重建，重启后仍可重试；folder 取自库，源目录与落地目录是同一个
    const result = createTask('scan', {
        mode: 'pending',
        libraryId: library.id,
        folder: library.folder,
        options: scanOptions
    })

    if (result.error) {
        setResponseStatus(event, 409)
        return useErrorRes(result.msg)
    }
    return { msg: '扫描任务已创建', taskId: result.taskId }
})
