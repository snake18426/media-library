/** 认证状态接口：返回是否登录、是否需要改密、当前用户名。 */
import { needPasswordChange, getSessionFromRequest, getUsername } from '../../utils/auth.ts'
import { globalState } from '../../libs/globalState.ts'

export default defineEventHandler((event) => {
    const isLoggedIn = getSessionFromRequest(event)
    return {
        authenticated: isLoggedIn,
        needChangePassword: needPasswordChange(),
        username: isLoggedIn ? getUsername() : null,
        siteName: globalState.site?.name || '媒体库',
        captchaEnabled: Boolean(globalState.site?.captchaEnabled)
    }
})
