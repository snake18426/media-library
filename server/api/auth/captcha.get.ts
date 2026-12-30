/** 登录验证码：返回 SVG 与一次性 id。只在系统设置里开启验证码时才有意义。 */
import { globalState } from '../../libs/globalState.ts'
import { createCaptcha } from '../../service/captcha.ts'

export default defineEventHandler((event) => {
    if (!globalState.site?.captchaEnabled) {
        setResponseStatus(event, 404)
        return useErrorRes('未启用图形验证码')
    }
    setHeader(event, 'Cache-Control', 'no-store')
    return createCaptcha()
})
