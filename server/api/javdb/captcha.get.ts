/** 获取 JAVDB 登录图形验证码（账号密码登录第一步）。 */
import { createJavdbCaptcha } from '../../service/datasources/JAVDB/auth.ts'

export default defineEventHandler(async (event) => {
    try {
        const data = await createJavdbCaptcha()
        return { ok: true, ...data }
    } catch (err) {
        setResponseStatus(event, 400)
        return useErrorRes(err instanceof Error ? err.message : '获取 JAVDB 验证码失败')
    }
})
