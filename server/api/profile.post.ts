/** 保存个人资料：昵称与头像。头像传 dataURL，按文件头判断格式后落盘。 */
import { imageExtension } from '../service/scrape/8.extras.ts'
import { clearAvatar, saveAvatar, saveProfileName } from '../db/profile.ts'

const MAX_AVATAR_BYTES = 4 * 1024 * 1024

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}

    if (typeof body.name === 'string') {
        saveProfileName(body.name)
    }

    if (body.removeAvatar) {
        await clearAvatar()
    }

    if (typeof body.avatar === 'string' && body.avatar.startsWith('data:')) {
        const base64 = body.avatar.split(',')[1] || ''
        const buffer = Buffer.from(base64, 'base64')
        if (!buffer.length) {
            setResponseStatus(event, 400)
            return useErrorRes('头像数据为空')
        }
        if (buffer.length > MAX_AVATAR_BYTES) {
            setResponseStatus(event, 400)
            return useErrorRes('头像不能超过 4MB')
        }
        const ext = imageExtension(buffer)
        // 头像统一存 jpg/png/webp；gif 动图也照存，展示时按扩展名给 Content-Type
        await saveAvatar(buffer, ext)
    }

    return { ok: true }
})
