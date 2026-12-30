/** 登录接口：校验账号密码，签发 HttpOnly 会话 cookie。 */
import { validateLogin, createSession, setSessionCookie, needPasswordChange, getUsername } from '../../utils/auth.ts'
import { globalState } from '../../libs/globalState.ts'
import { verifyCaptcha } from '../../service/captcha.ts'

export default defineEventHandler(async (event) => {
    const { username, password, captchaId, captchaText } = (await readBody(event)) || {}

    // 开启验证码时先验码：连错一次都要重新取图，避免被脚本反复试密码
    if (globalState.site?.captchaEnabled && !verifyCaptcha(captchaId, captchaText)) {
        setResponseStatus(event, 401)
        return { error: true, msg: '验证码错误或已过期，请重新输入', captcha: true }
    }

    if (!validateLogin(username, password)) {
        setResponseStatus(event, 401)
        return { error: true, msg: '账号或密码错误' }
    }
    setSessionCookie(event, createSession(String(username || '').trim() || 'admin'))
    return {
        msg: '登录成功',
        needChangePassword: needPasswordChange(),
        username: getUsername()
    }
})
