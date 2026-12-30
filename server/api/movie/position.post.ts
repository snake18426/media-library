/** 上报播放进度：播放器定时 / 暂停 / 关闭时调用。 */
import { savePlayState } from '../../db/playState.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const key = typeof body.key === 'string' ? body.key : ''
    if (!key) return useErrorRes('缺少影片标识')
    const state = savePlayState({
        itemId: key,
        partIndex: Number(body.part) || 0,
        position: Number(body.position) || 0,
        duration: Number(body.duration) || 0,
        played: Boolean(body.played)
    })
    return { state }
})
