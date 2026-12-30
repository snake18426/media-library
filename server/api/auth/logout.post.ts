/** 退出登录：清除会话 cookie。 */
import { clearSessionCookie } from '../../utils/auth.ts'

export default defineEventHandler((event) => {
    clearSessionCookie(event)
    return { msg: '已退出登录' }
})
