/** 个人头像：读 data/profile/avatar.*，按扩展名给 Content-Type。 */
import { readFile } from 'fs/promises'
import { findAvatarFile } from '../../db/profile.ts'

const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }

export default defineEventHandler(async (event) => {
    const file = await findAvatarFile()
    if (!file) return sendNoContent(event, 404)
    setHeader(event, 'Content-Type', MIME[file.slice(file.lastIndexOf('.')).toLowerCase()] || 'image/jpeg')
    setHeader(event, 'Cache-Control', 'private, max-age=300')
    return readFile(file)
})
