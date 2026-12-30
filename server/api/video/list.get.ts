/** 返回待整理 / 已整理列表与当前工作状态。 */
import { globalState } from '../../libs/globalState.ts'

export default defineEventHandler(() => {
    return {
        state: globalState.currentStatus,
        // 「待整理 / 已整理」现在只是同一个库的两种筛选：organized 字段决定整理过没有
        pending: globalState.movies.filter((movie) => !movie.organized),
        organized: globalState.movies.filter((movie) => movie.organized)
    }
})
