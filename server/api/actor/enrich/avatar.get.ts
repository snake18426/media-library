/** 确认弹层用的头像预览：还没落盘，只在内存里，确认应用后才写文件 */
import { getPendingAvatar } from '../../../service/actor/enrich.ts'

const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }

export default defineEventHandler((event) => {
    const avatar = getPendingAvatar()
    if (!avatar) return sendNoContent(event, 404)
    setHeader(event, 'Content-Type', MIME[avatar.ext] || 'image/jpeg')
    setHeader(event, 'Cache-Control', 'no-store')
    return avatar.buffer
})
