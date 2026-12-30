/** 读取播放进度：换设备 / 换浏览器时据此续播。 */
import { getPlayState } from '../../db/playState.ts'

export default defineEventHandler((event) => {
    const { key, part } = getQuery(event)
    if (typeof key !== 'string' || !key) return useErrorRes('缺少影片标识')
    const state = getPlayState(key, Number(part) || 0)
    return { state }
})
