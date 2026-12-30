/** 修改密码接口：校验旧密码，写入新哈希并清除强制改密标记。 */
import { changePassword, getSessionFromRequest } from '../../utils/auth.ts'

export default defineEventHandler(async (event) => {
    if (!getSessionFromRequest(event)) {
        setResponseStatus(event, 401)
        return { error: true, msg: '请先登录' }
    }
    const { oldPassword, newPassword } = (await readBody(event)) || {}
    if (!newPassword || String(newPassword).length < 6) {
        return { error: true, msg: '新密码至少 6 位' }
    }
    if (!changePassword(oldPassword, newPassword)) {
        return { error: true, msg: '原密码错误' }
    }
    return { msg: '密码修改成功' }
})
