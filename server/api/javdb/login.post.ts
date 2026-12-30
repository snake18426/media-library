/** JAVDB 账号密码登录：提交账号、密码与图形验证码，成功后返回 Cookie 供设置页保存。 */
import { submitJavdbLogin } from '../../service/datasources/JAVDB/auth.ts'

export default defineEventHandler(async (event) => {
    const body = ((await readBody(event)) || {}) as Record<string, unknown>
    const id = String(body.id || '').trim()
    const username = String(body.username || '').trim()
    const password = String(body.password || '')
    const captcha = String(body.captcha || '').trim()
    if (!id || !username || !password || !captcha) {
        setResponseStatus(event, 400)
        return useErrorRes('请填写 JAVDB 账号、密码和图形验证码')
    }
    try {
        const result = await submitJavdbLogin(id, username, password, captcha)
        if (!result.ok) {
            setResponseStatus(event, 400)
            return useErrorRes(result.error || 'JAVDB 登录失败')
        }
        return { ok: true, cookie: result.cookie, msg: 'JAVDB 登录成功，Cookie 已填入，请保存设置' }
    } catch (err) {
        setResponseStatus(event, 400)
        return useErrorRes(err instanceof Error ? err.message : 'JAVDB 登录失败')
    }
})
