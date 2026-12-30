/** 读取个人资料：昵称、头像地址（带版本号，换头像后立刻生效）。 */
import { readProfile } from '../db/profile.ts'
import { getUsername } from '../utils/auth.ts'

export default defineEventHandler(() => {
    const profile = readProfile()
    const avatar = profile.avatarExt ? `/api/image/profile?v=${encodeURIComponent(profile.avatarExt)}` : ''
    return {
        name: profile.name,
        displayName: profile.name || getUsername() || 'admin',
        username: getUsername() || 'admin',
        avatar: avatar ? `${avatar}&t=${Date.now()}` : ''
    }
})
