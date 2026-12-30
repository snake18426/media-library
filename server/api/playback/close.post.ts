/** 主动关掉一路（或全部）转码播放：杀掉 ffmpeg，立刻让出并发名额。 */
import { closeAllTranscodeSessions, closeTranscodeSession } from '../../libs/transcodeSessions.ts'

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    if (body.all === true) {
        const closed = closeAllTranscodeSessions()
        return { closed, msg: closed ? `已关闭 ${closed} 路播放` : '当前没有正在转码的播放' }
    }
    if (!body.id) {
        setResponseStatus(event, 400)
        return { error: true, msg: '缺少会话 id' }
    }
    if (!closeTranscodeSession(String(body.id))) {
        setResponseStatus(event, 404)
        return { error: true, msg: '这一路已经结束了' }
    }
    return { closed: 1, msg: '已关闭该路播放' }
})
