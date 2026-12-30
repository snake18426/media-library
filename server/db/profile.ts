/** 个人资料：昵称与头像。头像存文件（data/profile/），昵称存 settings 表。 */
import { existsSync } from 'fs'
import { mkdir, readFile, readdir, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import { dataDir } from './index.ts'
import { readSetting, writeSetting } from './settings.ts'

export const profileDir = join(dataDir, 'profile')

export interface ProfileSetting {
    /** 显示昵称；空则回退到登录用户名 */
    name: string
    /** 头像文件扩展名，空表示没设过头像 */
    avatarExt: string
}

const EMPTY: ProfileSetting = { name: '', avatarExt: '' }

export const readProfile = (): ProfileSetting => {
    const saved = readSetting<ProfileSetting>('profile', EMPTY)
    return { name: saved.name || '', avatarExt: saved.avatarExt || '' }
}

export const avatarFilePath = (ext: string): string => join(profileDir, `avatar${ext}`)

/** 找现有头像（可能换过格式，只保留一份） */
export async function findAvatarFile(): Promise<string | null> {
    if (!existsSync(profileDir)) return null
    const files = await readdir(profileDir)
    const hit = files.find((name) => /^avatar\.(jpe?g|png|webp|gif)$/i.test(name))
    return hit ? join(profileDir, hit) : null
}

/** 保存头像：先清掉旧文件再写新的，避免多种扩展名共存 */
export async function saveAvatar(buffer: Buffer, ext: string): Promise<void> {
    await mkdir(profileDir, { recursive: true })
    const old = await findAvatarFile()
    if (old) await unlink(old).catch((): void => undefined)
    await writeFile(avatarFilePath(ext), buffer)
    const current = readProfile()
    writeSetting('profile', { ...current, avatarExt: ext })
}

export const readAvatar = async (file: string): Promise<Buffer> => readFile(file)

export function saveProfileName(name: string): void {
    const current = readProfile()
    writeSetting('profile', { ...current, name: name.trim().slice(0, 24) })
}

/** 清空头像（个人设置里「移除头像」用） */
export async function clearAvatar(): Promise<void> {
    const file = await findAvatarFile()
    if (file) await unlink(file).catch((): void => undefined)
    const current = readProfile()
    writeSetting('profile', { ...current, avatarExt: '' })
}
