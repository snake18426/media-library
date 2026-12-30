/** 演员档案：主名 + 别名 + 头像 + 基本资料。统计与筛选按别名归并到主名。 */
import { existsSync } from 'fs'
import { rename, unlink } from 'fs/promises'
import { join } from 'path'
import { dataDir, getDb } from './index.ts'
import { clearActorLinks, moveActorLinks } from './itemActors.ts'
import { traditionalToSimplified } from '../libs/chineseConvert.ts'
import { actorThumbPath, legacyActorThumbPath } from '../service/thumbs.ts'

/**
 * 匹配用的键：转简体 + 小写。
 * 同一人常有繁简两种写法（森澤佳奈 / 森泽佳奈），只按原文比会被当成两个人，
 * 于是补全改名之后旧写法又会被扫描重新建出一条空档案。
 */
const actorKey = (name: string): string => traditionalToSimplified(String(name || '').trim()).toLowerCase()

export interface ActorRow {
    id: number
    name: string
    aliases: string[]
    avatar: string | null
    birthday: string | null
    height: number | null
    cup: string | null
    bust: number | null
    waist: number | null
    hips: number | null
    birthplace: string | null
    hobby: string | null
    debut: string | null
    /** 星座（来自演员资料页，例如「金牛座」） */
    zodiac: string | null
    /** 特征标签，例如 美人 / 美乳 / 肤白 */
    feature: string[]
    /** 简介：资料页的一段人物介绍 */
    bio: string | null
    /**
     * 人工确认为「独立的人」。
     * 同名很常见，扫描只能按名字连，所以拆出来的档案要打这个标记：
     * 自动合并（启动时 / 补全后）永远不碰它，只能人工显式合并。
     */
    distinct: boolean
    /** 收藏星标（简单标记，不进自定义片单） */
    favorite: boolean
    note: string | null
    updatedAt: number
}

export interface ActorPatch {
    /** 指定要更新的档案；不传就按 name 找（同名时挑资料最全的） */
    id?: number
    name: string
    aliases?: string[]
    avatar?: string | null
    birthday?: string | null
    height?: number | null
    cup?: string | null
    bust?: number | null
    waist?: number | null
    hips?: number | null
    birthplace?: string | null
    hobby?: string | null
    debut?: string | null
    zodiac?: string | null
    feature?: string[]
    bio?: string | null
    distinct?: boolean
    note?: string | null
}

interface RawRow {
    id: number
    name: string
    aliases: string
    avatar: string | null
    birthday: string | null
    height: number | null
    cup: string | null
    bust: number | null
    waist: number | null
    hips: number | null
    birthplace: string | null
    hobby: string | null
    debut: string | null
    zodiac: string | null
    feature: string | null
    bio: string | null
    is_distinct: number
    favorite: number
    note: string | null
    updated_at: number
}

/** 别名存的是 JSON；内容损坏时按「没有别名」处理，不要拖垮整行 */
const parseAliases = (raw: string): string[] => {
    try {
        const parsed: unknown = JSON.parse(raw || '[]')
        return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : []
    } catch {
        return []
    }
}

const toActor = (row: RawRow): ActorRow => {
    return {
        id: Number(row.id),
        name: row.name,
        aliases: parseAliases(row.aliases),
        avatar: row.avatar,
        birthday: row.birthday,
        height: row.height,
        cup: row.cup,
        bust: row.bust,
        waist: row.waist,
        hips: row.hips,
        birthplace: row.birthplace,
        hobby: row.hobby,
        debut: row.debut,
        zodiac: row.zodiac,
        feature: parseAliases(row.feature || '[]'),
        bio: row.bio,
        distinct: Boolean(row.is_distinct),
        favorite: Boolean(row.favorite),
        note: row.note,
        updatedAt: row.updated_at
    }
}

/**
 * 有没有「实质资料」。
 * 扫描入库会给每个名字建一条空档案，判断别名归属时不能把空档案当成占位：
 * 否则「森沢かな」这种只由扫描建出来的空行，会让补全后的别名全部被跳过。
 */
export const isActorRich = (actor: ActorRow): boolean =>
    actor.aliases.length > 0 || Boolean(actor.birthday || actor.height || actor.cup || actor.bust || actor.hobby || actor.bio || actor.zodiac || actor.feature.length)

export function listActorRows(): ActorRow[] {
    const rows = getDb().prepare('SELECT * FROM actors').all() as unknown as RawRow[]
    return rows.map(toActor)
}

/**
 * 按名字取档案。允许同名，所以可能有多条：
 * 先按原字符串精确匹配，再按「转简体 + 小写」匹配，最后挑资料最全的那条。
 */
export function getActor(name: string): ActorRow | null {
    const db = getDb()
    const exact = db.prepare('SELECT * FROM actors WHERE name = ?').all(name) as unknown as RawRow[]
    const pool = exact.length ? exact : (db.prepare('SELECT * FROM actors').all() as unknown as RawRow[]).filter((row) => actorKey(row.name) === actorKey(name))
    if (!pool.length) return null
    return pool.map(toActor).sort((a, b) => richness(b) - richness(a) || a.id - b.id)[0]
}

/**
 * 新建一条档案（允许同名）。
 * saveActor 会优先更新同名档案，所以「确实要再建一位同名演员」时走这个入口。
 */
export function createActor(name: string): ActorRow {
    const trimmed = String(name || '').trim()
    const result = getDb().prepare('INSERT INTO actors (name, aliases, updated_at) VALUES (?, \'[]\', ?)').run(trimmed, Date.now())
    return getActorById(Number(result.lastInsertRowid)) as ActorRow
}

/** 同名演员的全部档案（给「合并同名」这类操作挑目标用） */
export function listActorsByName(name: string): ActorRow[] {
    const key = actorKey(name)
    return listActorRows()
        .filter((row) => actorKey(row.name) === key)
        .sort((a, b) => richness(b) - richness(a) || a.id - b.id)
}

export function getActorById(id: number): ActorRow | null {
    const row = getDb().prepare('SELECT * FROM actors WHERE id = ?').get(id) as unknown as RawRow | undefined
    return row ? toActor(row) : null
}

/** 切换收藏星标；返回更新后的档案，不存在返回 null */
export function setActorFavorite(id: number, favorite: boolean): ActorRow | null {
    const db = getDb()
    const result = db.prepare('UPDATE actors SET favorite = ? WHERE id = ?').run(favorite ? 1 : 0, id)
    if (!result.changes) return null
    return getActorById(id)
}

/**
 * 名字（小写）→ 主名的映射。
 * 档案名优先、别名其次，且大小写不敏感：Miru / miru / MIRU 会归到同一位。
 */
export function buildAliasIndex(): Map<string, string> {
    const rows = listActorRows()
    const index = new Map<string, string>()

    /*
     * 优先级：有资料的档案 > 别名 > 空档案。
     * 扫描入库会给每个名字建空档案，所以「miru」这种只有名字的行不该挡住
     * 「Miru 把 miru 当别名」这条更可信的关系。
     */
    for (const actor of rows) if (isActorRich(actor)) index.set(actorKey(actor.name), actor.name)
    for (const actor of rows) {
        for (const alias of actor.aliases) {
            const key = actorKey(alias)
            if (!index.has(key)) index.set(key, actor.name)
        }
    }
    for (const actor of rows) {
        const key = actorKey(actor.name)
        if (!index.has(key)) index.set(key, actor.name)
    }
    return index
}

/**
 * 合并「既是独立档案、又是别人别名」的重复演员：
 * 把从属行的名字与别名并进主档，然后删掉从属行。
 * 例：Miru 的别名里有 坂道みる，而 坂道みる 自己也有档案 → 合并成一位。
 */
export async function mergeDuplicateActors(): Promise<{ merged: number; names: string[] }> {
    const rows = listActorRows()
    const ownerByAlias = new Map<string, ActorRow>()
    for (const row of rows) {
        for (const alias of row.aliases) {
            const key = actorKey(alias)
            if (!key || key === actorKey(row.name)) continue
            if (!ownerByAlias.has(key)) ownerByAlias.set(key, row)
        }
    }

    const merged: string[] = []
    for (const row of rows) {
        if (row.distinct) continue
        const owner = ownerByAlias.get(actorKey(row.name))
        if (!owner || owner.distinct || owner.id === row.id) continue
        // 互指（A 的别名里有 B，B 的别名里也有 A）时保留别名更多的一方，避免互相删光
        const ownerMentionsRow = owner.aliases.some((alias) => actorKey(alias) === actorKey(row.name))
        if (ownerMentionsRow && row.aliases.length > owner.aliases.length) continue
        // 主档可能刚被别的行合并过，按 id 重新取一次最新数据
        const current = getActorById(owner.id)
        if (!current) continue
        if (await mergeRowInto(current, row)) merged.push(`${row.name} → ${current.name}`)
    }

    /*
     * 第二轮：名字本身只是繁简差异的重复行（森澤佳奈 / 森泽佳奈）。
     * 扫描会按作品里的写法建空档案，补全改名后又可能建出另一条，
     * 这类行互相都不在对方别名里，只能按「归一后的名字」判重。
     */
    const groups = new Map<string, ActorRow[]>()
    for (const row of listActorRows()) {
        const key = actorKey(row.name)
        groups.set(key, [...(groups.get(key) || []), row])
    }
    for (const group of groups.values()) {
        // 标了 distinct 的档案不参与自动合并，同名也可以长期共存
        const candidates = group.filter((row) => !row.distinct)
        if (candidates.length < 2) continue
        // 资料更全的当主档；一样全就留 id 小的（更早入库）
        const keeper = [...candidates].sort((a, b) => richness(b) - richness(a) || a.id - b.id)[0]
        for (const row of candidates) {
            if (row.id === keeper.id) continue
            const current = getActorById(keeper.id)
            if (!current) continue
            if (await mergeRowInto(current, row)) merged.push(`${row.name} → ${current.name}`)
        }
    }
    return { merged: merged.length, names: merged }
}

/** 资料充实度：合并时用来挑主档 */
const richness = (actor: ActorRow): number =>
    [actor.birthday, actor.zodiac, actor.height, actor.cup, actor.bust, actor.waist, actor.hips, actor.bio, actor.avatar].filter(Boolean).length +
    actor.aliases.length +
    actor.feature.length

/** 把 row 并进 current：别名、字段、头像文件与关联行都保留，然后删掉 row */
async function mergeRowInto(current: ActorRow, row: ActorRow): Promise<boolean> {
    const aliases = [...new Set([...current.aliases, row.name, ...row.aliases].map((value) => value.trim()).filter(Boolean))]
    await moveAvatar(row.name, current.name)
    saveActor({
        id: current.id,
        name: current.name,
        aliases,
        avatar: current.avatar || row.avatar,
        birthday: current.birthday || row.birthday,
        height: current.height || row.height,
        cup: current.cup || row.cup,
        bust: current.bust || row.bust,
        waist: current.waist || row.waist,
        hips: current.hips || row.hips,
        birthplace: current.birthplace || row.birthplace,
        hobby: current.hobby || row.hobby,
        debut: current.debut || row.debut,
        zodiac: current.zodiac || row.zodiac,
        feature: current.feature.length ? current.feature : row.feature,
        bio: current.bio || row.bio
    })
    // 作品归属与人工钉住都跟着走，再删档案
    moveActorLinks(getDb(), row.id, current.id)
    deleteActor(row.id)
    return true
}

/** 把任意名字归一到主名（没有档案就返回原名字） */
export function canonicalActor(name: string, index = buildAliasIndex()): string {
    const trimmed = name.trim()
    return index.get(actorKey(trimmed)) || trimmed
}

/** 主名对应的全部名字（含别名），筛选某位演员的作品时用 */
export function actorSynonyms(name: string): string[] {
    const actor = getActor(name)
    return actor ? [actor.name, ...actor.aliases] : [name]
}

export function saveActor(patch: ActorPatch): ActorRow {
    const name = patch.name.trim()
    // 优先按 id 定位：演员允许同名，光靠 name 可能改错人
    const current = (patch.id ? getActorById(patch.id) : null) || getActor(name)
    const merged = {
        id: current?.id || 0,
        name,
        aliases: patch.aliases ?? current?.aliases ?? [],
        avatar: patch.avatar !== undefined ? patch.avatar : (current?.avatar ?? null),
        birthday: patch.birthday !== undefined ? patch.birthday : (current?.birthday ?? null),
        height: patch.height !== undefined ? patch.height : (current?.height ?? null),
        cup: patch.cup !== undefined ? patch.cup : (current?.cup ?? null),
        bust: patch.bust !== undefined ? patch.bust : (current?.bust ?? null),
        waist: patch.waist !== undefined ? patch.waist : (current?.waist ?? null),
        hips: patch.hips !== undefined ? patch.hips : (current?.hips ?? null),
        birthplace: patch.birthplace !== undefined ? patch.birthplace : (current?.birthplace ?? null),
        hobby: patch.hobby !== undefined ? patch.hobby : (current?.hobby ?? null),
        debut: patch.debut !== undefined ? patch.debut : (current?.debut ?? null),
        zodiac: patch.zodiac !== undefined ? patch.zodiac : (current?.zodiac ?? null),
        feature: patch.feature ?? current?.feature ?? [],
        bio: patch.bio !== undefined ? patch.bio : (current?.bio ?? null),
        distinct: patch.distinct ?? current?.distinct ?? false,
        note: patch.note !== undefined ? patch.note : (current?.note ?? null),
        updatedAt: Date.now()
    }
    // 别名去重、去掉与主名重复的项
    merged.aliases = [...new Set(merged.aliases.map((alias) => alias.trim()).filter((alias) => alias && alias !== name))]

    const db = getDb()
    const values = [
        merged.name,
        JSON.stringify(merged.aliases),
        merged.avatar,
        merged.birthday,
        merged.height,
        merged.cup,
        merged.bust,
        merged.waist,
        merged.hips,
        merged.birthplace,
        merged.hobby,
        merged.debut,
        merged.zodiac,
        JSON.stringify(merged.feature),
        merged.bio,
        merged.distinct ? 1 : 0,
        merged.note,
        merged.updatedAt
    ] as const

    /*
     * name 不再是主键（允许同名），所以不能用 ON CONFLICT(name)：
     * 有 id / 已存在就 UPDATE，否则 INSERT 拿新 id。
     */
    if (merged.id) {
        db.prepare(
            `UPDATE actors SET name = ?, aliases = ?, avatar = ?, birthday = ?, height = ?, cup = ?, bust = ?, waist = ?,
                hips = ?, birthplace = ?, hobby = ?, debut = ?, zodiac = ?, feature = ?, bio = ?, is_distinct = ?, note = ?, updated_at = ?
             WHERE id = ?`
        ).run(...values, merged.id)
    } else {
        const result = db
            .prepare(
                `INSERT INTO actors (name, aliases, avatar, birthday, height, cup, bust, waist, hips, birthplace, hobby, debut, zodiac, feature, bio, is_distinct, note, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(...values)
        merged.id = Number(result.lastInsertRowid)
    }
    return getActorById(merged.id) || { ...merged, id: merged.id }
}

/** 删档案：只删资料与关联行，不动影片里的名字 */
export function deleteActor(target: number | string): void {
    const db = getDb()
    const row = typeof target === 'number' ? getActorById(target) : getActor(target)
    if (!row) return
    clearActorLinks(db, row.id)
    db.prepare('DELETE FROM actors WHERE id = ?').run(row.id)
}

/**
 * 给一批名字建空档案（已经有人叫这个名字 / 已经把它当别名就跳过）。
 * 注意：actors.name 不唯一，INSERT OR IGNORE 已经没有冲突可依，必须自己判重。
 */
export function ensureActors(names: string[]): void {
    const db = getDb()
    const unique = [...new Set(names.map((name) => name.trim()).filter(Boolean))]
    if (!unique.length) return
    const existing = new Set<string>()
    for (const row of listActorRows()) {
        existing.add(actorKey(row.name))
        for (const alias of row.aliases) existing.add(actorKey(alias))
    }
    const insert = db.prepare('INSERT INTO actors (name, aliases, updated_at) VALUES (?, \'[]\', ?)')
    for (const name of unique) {
        const key = actorKey(name)
        if (!key || existing.has(key)) continue
        insert.run(name, Date.now())
        existing.add(key)
    }
}

/**
 * 补齐存量演员档案（启动时跑一次，幂等）。
 *
 * items.actors 列在 v20 已经删掉（演员改成 item_actors 关联表 + actors 档案），
 * 这里曾经还在 JSON 拆解 items.actors，启动时必抛 no such column —— 改成从关联表取署名，
 * 顺带把只在署名里出现、还没建档的演员补上。
 */
export function backfillActors(): number {
    const db = getDb()
    const rows = db.prepare('SELECT DISTINCT credit_name AS name FROM item_actors WHERE credit_name <> \'\'').all() as unknown as { name: string }[]
    if (!rows.length) return 0
    ensureActors(rows.map((row) => String(row.name || '')))
    return rows.length
}

const AVATAR_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif']
const avatarDir = join(dataDir, 'actors')

/** 文件名安全化（与 service/scrape/8.extras 的规则保持一致） */
const safeFile = (name: string): string =>
    name
        .trim()
        .replace(/[\\/:*?"<>|\r\n]/g, '_')
        .replace(/\s+/g, ' ')
        .slice(0, 60)

const avatarFile = (name: string): string | null => {
    const base = join(avatarDir, safeFile(name))
    for (const ext of AVATAR_EXTS) if (existsSync(base + ext)) return base + ext
    return null
}

/** 小图可能是 _sm.jpg 或 _sm.webp，新布局在 thumbs/actor，旧布局混在原图目录；删除时两种都清 */
const thumbFiles = (file: string): string[] => [
    actorThumbPath(file, '.webp'), actorThumbPath(file, '.jpg'),
    legacyActorThumbPath(file, '.webp'), legacyActorThumbPath(file, '.jpg'),
]

/**
 * 合并时把头像文件改名到目标名下。
 * 不做这一步的话，行删了、文件还叫旧名字，目标就「没有头像」了。
 */
async function moveAvatar(fromName: string, toName: string): Promise<void> {
    const from = avatarFile(fromName)
    if (!from) return
    const ext = from.slice(from.lastIndexOf('.'))
    const target = join(avatarDir, safeFile(toName) + ext)
    if (existsSync(target)) {
        for (const stale of thumbFiles(from)) await unlink(stale).catch((): void => undefined)
        return
    }
    await rename(from, target).catch((): void => undefined)
    // 旧小图按旧名存放，直接删掉，新小图由图片接口按需重建
    for (const stale of thumbFiles(from)) await unlink(stale).catch((): void => undefined)
}

/** 把 source 合并进 target：名字与别名并入、头像改名、资料补空、删除 source。返回最新的 target */
export async function mergeActorInto(targetId: number, sourceId: number): Promise<ActorRow | null> {
    const target = getActorById(targetId)
    const source = getActorById(sourceId)
    if (!target || !source || target.id === source.id) return target

    const aliases = [...new Set([...target.aliases, source.name, ...source.aliases].map((value) => value.trim()).filter(Boolean))]
    const merged = saveActor({
        id: target.id,
        name: target.name,
        aliases,
        avatar: target.avatar || source.avatar,
        birthday: target.birthday || source.birthday,
        height: target.height || source.height,
        cup: target.cup || source.cup,
        bust: target.bust || source.bust,
        waist: target.waist || source.waist,
        hips: target.hips || source.hips,
        birthplace: target.birthplace || source.birthplace,
        hobby: target.hobby || source.hobby,
        debut: target.debut || source.debut,
        zodiac: target.zodiac || source.zodiac,
        feature: target.feature.length ? target.feature : source.feature,
        bio: target.bio || source.bio
    })
    // 收藏标记归并：任一被合并档案为真，keeper 保留收藏
    const favorite = target.favorite || source.favorite
    const mergedWithFavorite = setActorFavorite(target.id, favorite) || merged
    await moveAvatar(source.name, target.name)
    moveActorLinks(getDb(), source.id, target.id)
    deleteActor(source.id)
    return mergedWithFavorite
}
