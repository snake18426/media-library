/**
 * 保存演员档案：资料字段 + 别名 + 头像。
 * 头像与前缀下载的图放在同一目录（data/actors），换格式时清掉旧文件。
 */
import { mkdir, unlink, writeFile } from 'fs/promises'
import { getActorById, mergeDuplicateActors, saveActor } from '../db/actors.ts'
import { actorAvatarBase, actorAvatarDir, findActorAvatarById, imageExtension } from '../service/scrape/8.extras.ts'
import { ensureActorThumb } from '../service/thumbs.ts'

const MAX_AVATAR_BYTES = 4 * 1024 * 1024

export default defineEventHandler(async (event) => {
    const body = (await readBody(event)) || {}
    const actor = getActorById(Number(body.id) || 0)
    if (!actor) {
        setResponseStatus(event, 404)
        return useErrorRes('演员不存在')
    }
    const name = actor.name

    let avatarExt: string | null | undefined
    if (body.removeAvatar) {
        const old = findActorAvatarById(actor.id, name)
        if (old) await unlink(old).catch((): void => undefined)
        avatarExt = null
    } else if (typeof body.avatar === 'string' && body.avatar.startsWith('data:')) {
        const buffer = Buffer.from(body.avatar.split(',')[1] || '', 'base64')
        if (!buffer.length) {
            setResponseStatus(event, 400)
            return useErrorRes('头像数据为空')
        }
        if (buffer.length > MAX_AVATAR_BYTES) {
            setResponseStatus(event, 400)
            return useErrorRes('头像不能超过 4MB')
        }
        const ext = imageExtension(buffer)
        await mkdir(actorAvatarDir, { recursive: true })
        const target = actorAvatarBase(actor.id, name) + ext
        const old = findActorAvatarById(actor.id, name)
        if (old && old !== target) await unlink(old).catch((): void => undefined)
        await writeFile(target, buffer)
        await ensureActorThumb(target)
        avatarExt = ext
    }

    const saved = saveActor({
        // 必须带 id：演员允许同名，只给 name 可能改到另一位同名档案
        id: actor.id,
        name,
        aliases: Array.isArray(body.aliases) ? body.aliases.map(String) : undefined,
        avatar: avatarExt,
        birthday: typeof body.birthday === 'string' ? body.birthday.trim() || null : undefined,
        height: body.height === undefined ? undefined : Number(body.height) || null,
        cup: typeof body.cup === 'string' ? body.cup.trim() || null : undefined,
        bust: body.bust === undefined ? undefined : Number(body.bust) || null,
        waist: body.waist === undefined ? undefined : Number(body.waist) || null,
        hips: body.hips === undefined ? undefined : Number(body.hips) || null,
        birthplace: typeof body.birthplace === 'string' ? body.birthplace.trim() || null : undefined,
        hobby: typeof body.hobby === 'string' ? body.hobby.trim() || null : undefined,
        debut: typeof body.debut === 'string' ? body.debut.trim() || null : undefined,
        zodiac: typeof body.zodiac === 'string' ? body.zodiac.trim() || null : undefined,
        feature: Array.isArray(body.feature) ? body.feature.map((value: unknown) => String(value).trim()).filter(Boolean) : undefined,
        bio: typeof body.bio === 'string' ? body.bio.trim() || null : undefined,
        note: typeof body.note === 'string' ? body.note.trim() || null : undefined
    })

    // 别名可能指向另一条档案，保存后立刻合并，避免列表里出现两个同一个人
    await mergeDuplicateActors()
    return { actor: saved, name, hasAvatar: Boolean(findActorAvatarById(saved.id, name)) }
})
