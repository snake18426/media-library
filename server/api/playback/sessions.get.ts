/** 当前正在串流的播放会话，供控制台「正在播放」面板查看。 */
import { listTranscodeSessions, MAX_TRANSCODE_SESSIONS } from '../../libs/transcodeSessions.ts'

export default defineEventHandler(() => ({
    list: listTranscodeSessions(),
    max: MAX_TRANSCODE_SESSIONS
}))
