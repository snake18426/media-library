/** 服务端全局鉴权：公开路径放行，其余要求会话；首次登录强制改密（生产）。 */
import { getSessionFromRequest, needPasswordChange, initAuth } from '../utils/auth.ts'

// 无需登录即可访问的路径
const publicPath = (path) => {
    if (/^\/_nuxt\//.test(path)) return true
    if (/^\/api\/auth\//.test(path)) return true
    // 站点名 / 默认主题 / 验证码开关：登录页也要用，且不含隐私数据
    if (path === '/api/appearance') return true
    if (['/logo.png', '/favicon.ico', '/robots.txt'].includes(path)) return true
    if (path === '/login' || path === '/setup') return true
    return false
}

export default defineEventHandler((event) => {
    const path = getRequestURL(event).pathname
    if (publicPath(path)) return

    initAuth()

    const isLoggedIn = getSessionFromRequest(event)
    if (!isLoggedIn) {
        if (path.startsWith('/api/')) {
            setResponseStatus(event, 401)
            return { error: true, code: 401, msg: '请先登录' }
        }
        return sendRedirect(event, '/login', 302)
    }

    // 首次登录强制修改密码：仅放行认证接口与 /setup 页面
    if (needPasswordChange() && path !== '/setup') {
        if (path.startsWith('/api/')) {
            setResponseStatus(event, 403)
            return { error: true, code: 403, msg: '请先修改默认密码', needChangePassword: true }
        }
        return sendRedirect(event, '/setup', 302)
    }
})
