/**
 * 女优头像：/api/image/actor?id=<演员 id>&name=<名字>。
 * 文件是 data/actors/<id>-<名字>.jpg；只有名字没有 id 时按旧格式 data/actors/<名字>.jpg 找。
 */
import { access, readFile } from 'fs/promises'
import { findActorAvatarById } from '../../service/scrape/8.extras.ts'
import { actorThumbPath, legacyActorThumbPath, ensureActorThumb } from '../../service/thumbs.ts'

/** 头像可能是 webp/jpg/png，按扩展名给 Content-Type，别一律当 JPEG */
const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }

const pathExists = async (target: string): Promise<boolean> => {
    try {
        await access(target)
        return true
    } catch {
        return false
    }
}

export default defineEventHandler(async (event) => {
    const name = String(getQuery(event).name || '').trim()
    const id = Number(getQuery(event).id) || 0
    if (!name && !id) return sendNoContent(event, 400)
    const file = findActorAvatarById(id, name)
    if (!file) return sendNoContent(event, 404)

    // sm=1：演员页与详情页胶囊只要几十像素，返回 180 宽的小图
    if (String(getQuery(event).sm) === '1') {
        // 小图可能是 Bun 下生成的 .webp，也可能是 Node 下的 .jpg；新布局在 thumbs/actor，旧布局混在原图目录兜底
        const candidates = [
            actorThumbPath(file, '.webp'), actorThumbPath(file, '.jpg'),
            legacyActorThumbPath(file, '.webp'), legacyActorThumbPath(file, '.jpg'),
        ]
        const exists = await Promise.all(candidates.map(pathExists))
        if (!exists.some(Boolean)) await ensureActorThumb(file)
        const smallPath = candidates[exists.findIndex(Boolean)]
        if (smallPath) {
            const ext = smallPath.slice(smallPath.lastIndexOf('.')).toLowerCase()
            setHeader(event, 'Content-Type', MIME[ext] || 'image/jpeg')
            setHeader(event, 'Cache-Control', 'private, max-age=86400')
            return readFile(smallPath)
        }
    }

    setHeader(event, 'Content-Type', MIME[file.slice(file.lastIndexOf('.')).toLowerCase()] || 'image/jpeg')
    setHeader(event, 'Cache-Control', 'private, max-age=86400')
    return readFile(file)
})
