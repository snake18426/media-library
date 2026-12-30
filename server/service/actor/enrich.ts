/**
 * 演员补全：抓 JavRate → 落库 → 合并重复。带进度状态，供演员页轮询显示。
 *
 * 为什么单独一层而不是直接写在接口里：
 * 抓取要串起「搜索页 → 详情页 → 头像下载」，一次几秒到十几秒，接口同步等待体验太差；
 * 这里把状态放进内存，接口只负责启动与查询，页面按进度条显示（和重新刮削一致）。
 *
 * 主名规则：以站点给的名字为准（搜索页与详情页都给简体），
 * 原名连同旧别名一起并成别名，这样「森沢かな → 森泽佳奈」之后，旧作品仍然能归到同一个人。
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { globalState } from '../../libs/globalState.ts'
import { traditionalToSimplified } from '../../libs/chineseConvert.ts'
import { getActor, getActorById, isActorRich, listActorRows, mergeDuplicateActors, saveActor, type ActorRow } from '../../db/actors.ts'
import { actorNameKey } from '../../db/itemActors.ts'
import { actorAvatarBase, actorAvatarDir, findActorAvatarById, imageExtension, moveActorAvatar, removeOtherActorAvatars } from '../scrape/8.extras.ts'
import { ensureActorThumb } from '../thumbs.ts'
import { downloadImage } from '../../libs/downloadImage.ts'
import { fetchActorProfileByName as fetchJavrateActor, type ActorProfile } from '../datasources/JAVRATE/actor.ts'
import { JavrateBlockedError } from '../datasources/JAVRATE/http.ts'
import { fetchActorProfileByName as fetchJavbusActor } from '../datasources/JAVBUS/actor.ts'
import { JavbusBlockedError } from '../datasources/JAVBUS/http.ts'
import { fetchActorProfileByName as fetchJavdbActor } from '../datasources/JAVDB/actor.ts'
import { JavdbBlockedError, JavdbLoginError } from '../datasources/JAVDB/http.ts'

/** 当前配置的演员补全源（默认 JAVRATE，保持旧行为） */
const currentActorSource = (): ActorProfileSource => {
    const source = globalState.scrapeSettings?.actorSource
    return source === 'JAVBUS' || source === 'JAVDB' ? source : 'JAVRATE'
}

const actorSourceName = (source: ActorProfileSource): string => (source === 'JAVRATE' ? 'JavRate' : source)

const actorSiteUrl = (source: ActorProfileSource): string => {
    if (source === 'JAVBUS') return globalState.scrapeSettings.JAVBUS || 'https://www.javbus.com'
    if (source === 'JAVDB') return globalState.scrapeSettings.JAVDB || 'https://javdb.com'
    return globalState.scrapeSettings.JAVRATE || 'https://www.javrate.com'
}

/** 被站点拦截 / 要求登录：批量任务要整体中止，单页补全提示去填对应 Cookie */
const isAuthBlockedError = (err: unknown): boolean =>
    err instanceof JavrateBlockedError || err instanceof JavbusBlockedError || err instanceof JavdbBlockedError || err instanceof JavdbLoginError

const describeEnrichError = (err: unknown): string => {
    if (err instanceof JavdbLoginError) return 'JAVDB 需要登录。到「控制台 → 刮削设置 → 采集选项」填写 JAVDB Cookie 再试'
    if (err instanceof JavdbBlockedError) return 'JAVDB 返回了 Cloudflare 验证页。到「控制台 → 刮削设置 → 采集选项」填写 JAVDB Cookie 再试'
    if (err instanceof JavbusBlockedError) return 'JAVBUS 返回了 Cloudflare 验证页。到「控制台 → 刮削设置 → 采集选项」填写 JAVBUS Cookie 再试'
    if (err instanceof JavrateBlockedError) {
        return 'JavRate 返回了 Cloudflare 验证页。到「控制台 → 刮削设置 → 采集选项」填写 JavRate Cookie 再试'
    }
    return err instanceof Error ? err.message : '补全失败'
}

export interface EnrichResult {
    /** 最终存活下来的演员 id（可能因为合并与入口 id 不同） */
    actorId: number
    /** 最终主名（站点给的简体写法） */
    name: string
    /** 主名是否被改过 */
    renamed: boolean
    previousName: string
    /** 实际写入的字段，用于生成提示文案 */
    fields: string[]
    aliasCount: number
    /** 因为属于别的演员而跳过的别名 */
    skippedAliases: { alias: string; owner: string }[]
    hasAvatar: boolean
    sourceUrl: string
}

export interface IdentityPlan {
    /** 最终主名（站点给的写法） */
    nextName: string
    /** 主名是否变了 */
    renamed: boolean
    /** 合并后的别名（不含主名，已去重） */
    aliases: string[]
    /** 被别的演员占用而跳过的别名 */
    skippedAliases: { alias: string; owner: string }[]
}

/**
 * 决定「补全后这个人叫什么、别名有哪些」。
 * 主名以站点为准；旧主名与旧别名一起并进别名，作品仍能按别名归到同一个人。
 * 已经是别人的别名就跳过 —— 宁可不写，也不把两个人揉成一个。
 */
export function planIdentity(input: {
    oldName: string
    oldAliases: string[]
    profileName: string
    profileAliases: string[]
    /** 小写名字 → 当前主名；用于发现别名冲突 */
    aliasIndex: Map<string, string>
}): IdentityPlan {
    const nextName = (input.profileName || input.oldName).trim()
    const mainKey = traditionalToSimplified(nextName).toLowerCase()
    const renamed = traditionalToSimplified(nextName) !== traditionalToSimplified(input.oldName)

    const seen = new Set<string>()
    const aliases: string[] = []
    const skippedAliases: { alias: string; owner: string }[] = []
    for (const raw of [input.oldName, ...input.oldAliases, ...input.profileAliases]) {
        const value = String(raw || '').trim()
        const key = traditionalToSimplified(value).toLowerCase()
        if (!key || key === mainKey || seen.has(key)) continue
        const owner = input.aliasIndex.get(key)
        if (owner && traditionalToSimplified(owner).toLowerCase() !== mainKey) {
            skippedAliases.push({ alias: value, owner })
            seen.add(key)
            continue
        }
        seen.add(key)
        aliases.push(value)
    }
    return { nextName, renamed, aliases, skippedAliases }
}

export interface EnrichState {
    running: boolean
    /** 抓完了但有歧义，正等用户确认（此时不写库） */
    waiting: boolean
    actorId: number
    name: string
    stage: string
    progress: number
    error: string | null
    result: EnrichResult | null
    /** waiting 时给确认弹层用的资料快照 */
    preview: EnrichPreview | null
    startedAt: number
    finishedAt: number
}

const idleState = (): EnrichState => ({
    running: false,
    waiting: false,
    actorId: 0,
    name: '',
    stage: '',
    progress: 0,
    error: null,
    result: null,
    preview: null,
    startedAt: 0,
    finishedAt: 0
})

let state: EnrichState = idleState()

/** 页面轮询用：只读快照 */
export const getEnrichState = (): EnrichState => ({ ...state })

const setStage = (stage: string, progress: number): void => {
    state.stage = stage
    state.progress = Math.max(state.progress, Math.min(99, progress))
}

/** 写入字段清单：给前端拼「已补全 X 项」 */
const collectFields = (profile: ActorProfile, hasAvatar: boolean): string[] => {
    const fields: string[] = []
    if (hasAvatar) fields.push('头像')
    if (profile.aliases.length) fields.push('别名')
    if (profile.birthday) fields.push('生日')
    if (profile.zodiac) fields.push('星座')
    if (profile.height) fields.push('身高')
    if (profile.cup) fields.push('罩杯')
    if (profile.bust || profile.waist || profile.hips) fields.push('三围')
    if (profile.birthplace) fields.push('出生地')
    if (profile.hobby) fields.push('爱好')
    if (profile.feature.length) fields.push('特征')
    if (profile.bio) fields.push('简介')
    return fields
}

/**
 * 头像先下到内存，不直接落盘：
 * 确认弹层要拿它给用户看，用户点「不应用」时文件系统一点痕迹都不留。
 * _s 大图 404 时退回 thumbnail。
 */
async function downloadAvatar(profile: ActorProfile, siteUrl: string): Promise<{ buffer: Buffer; ext: string } | null> {
    if (!profile.avatarUrl) return null
    try {
        let buffer = await downloadImage(profile.avatarUrl, siteUrl)
        if (!buffer?.length && /_s\.webp$/i.test(profile.avatarUrl)) {
            buffer = await downloadImage(profile.avatarUrl.replace(/_s\.webp$/i, '_thumbnail.webp'), siteUrl)
        }
        if (!buffer?.length) return null
        return { buffer, ext: imageExtension(buffer) }
    } catch (err) {
        console.warn(`演员头像下载失败：${err instanceof Error ? err.message : err}`)
        return null
    }
}

/** 把内存里的头像落盘：清掉该演员其它扩展名的旧文件，再写 + 生成小图 */
async function writeAvatar(actorId: number, name: string, avatar: { buffer: Buffer; ext: string }): Promise<string> {
    await mkdir(actorAvatarDir, { recursive: true })
    const target = actorAvatarBase(actorId, name) + avatar.ext
    await removeOtherActorAvatars(name, target)
    await writeFile(target, avatar.buffer)
    await ensureActorThumb(target)
    return avatar.ext
}

/** 待确认的补全：抓完先挂在这里，用户点「应用」才写库 */
interface PendingJob {
    actorId: number
    oldName: string
    profile: ActorProfile
    plan: IdentityPlan
    avatar: { buffer: Buffer; ext: string } | null
    warnings: string[]
}

let pending: PendingJob | null = null

/** 确认弹层用的资料快照（不含二进制） */
export interface EnrichPreview {
    name: string
    aliases: string[]
    birthday: string | null
    zodiac: string | null
    height: number | null
    cup: string | null
    bust: number | null
    waist: number | null
    hips: number | null
    birthplace?: string | null
    hobby?: string | null
    feature: string[]
    bio: string | null
    hasAvatar: boolean
    sourceUrl: string
    matchedBy: string
    hits: number
    renamed: boolean
    warnings: string[]
}

/** 确认弹层要显示的头像（内存里的原图，没确认不落盘） */
export const getPendingAvatar = (): { buffer: Buffer; ext: string } | null => pending?.avatar || null

/**
 * 判断「抓到的可能是另一个人」。
 *
 * 只在真正会写错人的时候打扰用户：
 * 1) 站点搜到多条结果 —— 谁是谁说不清，必须让人选；
 * 2) 站点主名和当前档案名不一致 —— 说明这一页是别人（拆出来的档案常走别名搜到原主）；
 * 3) 档案被手动标了「独立档案」—— 用户明确说过别自动合并。
 * 其它情况（唯一结果、名字一致）直接应用，不多一步。
 */
export function ambiguity(actorRow: ActorRow, profile: ActorProfile, others: ActorRow[] = []): string[] {
    const warnings: string[] = []
    const siteName = traditionalToSimplified(profile.name || '')

    const hits = profile.match?.hits || 0
    if (hits > 1) warnings.push(`站点搜到 ${hits} 条结果，匹配到的是「${profile.match?.matchedName || siteName}」，确认是不是本人`)

    /*
     * 主名写法不同（桃谷エリカ → 桃谷绘里香）**不算歧义**：这是站点给的规范写法，直接改名即可。
     * 真正要拦的是「站点这一页其实是库里另一位演员的」——比如拆出来的「森泽佳奈（副档）」
     * 用别名搜到了「森泽佳奈」那一页，这时写进去就是别人的资料。
     */
    const siteKey = actorNameKey(profile.name)
    if (siteKey && siteKey !== actorNameKey(actorRow.name)) {
        const owner = others.find((row) => row.id !== actorRow.id && actorNameKey(row.name) === siteKey)
        if (owner) warnings.push(`站点主名「${profile.name}」已经是库里另一位演员的档案，确认不是抓错页`)
    }

    if (actorRow.distinct) warnings.push('这条被标为「独立档案」，确认这页资料确实属于她')
    return warnings
}

const buildPreview = (job: Omit<PendingJob, 'actorId' | 'oldName'>): EnrichPreview => ({
    name: job.profile.name,
    aliases: job.plan.aliases,
    birthday: job.profile.birthday,
    zodiac: job.profile.zodiac,
    height: job.profile.height,
    cup: job.profile.cup,
    bust: job.profile.bust,
    waist: job.profile.waist,
    hips: job.profile.hips,
    birthplace: job.profile.birthplace ?? null,
    hobby: job.profile.hobby ?? null,
    feature: job.profile.feature,
    bio: job.profile.bio,
    hasAvatar: Boolean(job.avatar),
    sourceUrl: job.profile.sourceUrl,
    matchedBy: job.profile.match?.by || 'name',
    hits: job.profile.match?.hits || 0,
    renamed: job.plan.renamed,
    warnings: job.warnings
})

/** 真正写库：确认与自动两条路都走这里 */
async function commit(job: PendingJob, includeAvatar: boolean): Promise<void> {
    const { actorId, oldName, profile, plan, avatar } = job
    setStage('写入头像', 70)
    // 改名时先把旧头像挪到新名下，抓不到新图也不会丢头像
    if (plan.renamed) await moveActorAvatar(oldName, plan.nextName)
    const ext = includeAvatar && avatar ? await writeAvatar(actorId, plan.nextName, avatar) : undefined

    setStage('保存资料', 78)
    saveActor({
        // 按 id 就地改：演员允许同名，改名不再需要「删旧行、建新行」
        id: actorId,
        name: plan.nextName,
        // 别名传空数组会把已有别名清掉，所以「没变」时传 undefined 表示不动
        aliases: plan.aliases.length ? plan.aliases : undefined,
        avatar: ext ?? undefined,
        // 站点没给值的字段不写，保留用户手填的内容
        birthday: profile.birthday ?? undefined,
        zodiac: profile.zodiac ?? undefined,
        height: profile.height ?? undefined,
        cup: profile.cup ?? undefined,
        bust: profile.bust ?? undefined,
        waist: profile.waist ?? undefined,
        hips: profile.hips ?? undefined,
        birthplace: profile.birthplace ?? undefined,
        hobby: profile.hobby ?? undefined,
        feature: profile.feature.length ? profile.feature : undefined,
        bio: profile.bio ?? undefined
    })

    setStage('合并重复演员', 88)
    await mergeDuplicateActors()

    // 合并不会碰 distinct 档案；仍然按 id 取最终结果更稳
    const final = getActorById(actorId) || getActor(plan.nextName)
    const finalName = final?.name || plan.nextName

    state.result = {
        actorId: final?.id ?? actorId,
        name: finalName,
        renamed: plan.renamed,
        previousName: oldName,
        fields: collectFields(profile, Boolean(ext) || Boolean(findActorAvatarById(actorId, finalName))),
        aliasCount: final?.aliases.length ?? plan.aliases.length,
        skippedAliases: plan.skippedAliases,
        hasAvatar: Boolean(findActorAvatarById(actorId, finalName)),
        sourceUrl: profile.sourceUrl
    }
    setStage('完成', 100)
}

/**
 * 抓取 + 规划，不写库。
 * report 为 null 时不改动全局进度状态 —— 批量任务里不能去抢演员页的进度条。
 */
async function prepareJob(actorId: number, report: ((stage: string, progress: number) => void) | null): Promise<{ job: PendingJob; warnings: string[] }> {
    const actorRow = getActorById(actorId)
    if (!actorRow) throw new Error('演员不存在')

    const source = currentActorSource()
    const siteUrl = actorSiteUrl(source)
    const userAgent = globalState.scrapeSettings.userAgent
    const oldName = actorRow.name
    const knownNames = actorRow.aliases || []

    report?.('搜索演员', 10)
    const profile =
        source === 'JAVBUS'
            ? await fetchJavbusActor(oldName, siteUrl, userAgent, knownNames)
            : source === 'JAVDB'
              ? await fetchJavdbActor(oldName, siteUrl, userAgent, knownNames)
              : await fetchJavrateActor(oldName, siteUrl, userAgent, knownNames)

    report?.('解析资料', 38)
    if (!profile) throw new Error(`${actorSourceName(source)} 没搜到这位演员，换个名字或先补上别名再试`)

    report?.('整理主名与别名', 48)
    /*
     * 冲突判断只算「有实质资料」的别的演员：
     * 1) 排除自己这条档案，否则旧主名与自己的别名全被当成人家的；
     * 2) 排除扫描建出来的空档案，那种行该被合并进来，不该挡住别名。
     */
    const selfKeys = new Set([traditionalToSimplified(oldName).toLowerCase()].filter(Boolean))
    const aliasIndex = new Map<string, string>()
    for (const actor of listActorRows()) {
        const nameKey = traditionalToSimplified(actor.name).toLowerCase()
        if (selfKeys.has(nameKey) || !isActorRich(actor)) continue
        aliasIndex.set(nameKey, actor.name)
        for (const alias of actor.aliases) {
            const key = traditionalToSimplified(alias).toLowerCase()
            if (key && !aliasIndex.has(key)) aliasIndex.set(key, actor.name)
        }
    }

    const plan = planIdentity({
        oldName,
        oldAliases: actorRow.aliases || [],
        profileName: profile.name || oldName,
        profileAliases: profile.aliases,
        aliasIndex
    })

    report?.('下载头像', 58)
    const avatar = await downloadAvatar(profile, siteUrl)
    const warnings = ambiguity(actorRow, profile, listActorRows())
    return { job: { actorId, oldName, profile, plan, avatar, warnings }, warnings }
}

/**
 * 跑一次补全（演员页手动触发）。调用方保证同一时间只有一个在跑。
 * 抓到资料后先判断有没有歧义：没有就直接写；有就停在「等待确认」，等用户点应用。
 */
async function execute(actorId: number): Promise<void> {
    const actorRow = getActorById(actorId)
    if (!actorRow) throw new Error('演员不存在')
    state.actorId = actorId
    state.name = actorRow.name

    const { job, warnings } = await prepareJob(actorId, setStage)
    if (!warnings.length) {
        await commit(job, true)
        return
    }

    // 有歧义：挂起等确认，不写库
    pending = job
    state.waiting = true
    state.preview = buildPreview({ avatar: job.avatar, plan: job.plan, profile: job.profile, warnings })
    setStage('等待确认', 92)
}

/** 批量任务用的结果：不挂起、不改全局进度，有歧义就算「跳过」留给人工事后看 */
export interface EnrichOutcome {
    status: 'applied' | 'skipped' | 'failed'
    /** 跳过 / 失败的原因（给任务详情展示） */
    reason?: string
    warnings?: string[]
}

/**
 * 后台任务里补全一位演员：
 * 没歧义就直接写；有歧义**不打扰用户**，记下来让人事后再看。
 * Cloudflare 拦截会向上抛，由任务整体中止（继续跑也全是失败）。
 */
export async function enrichActorForJob(actorId: number): Promise<EnrichOutcome> {
    try {
        const { job, warnings } = await prepareJob(actorId, null)
        if (warnings.length) {
            return { status: 'skipped', reason: warnings[0], warnings }
        }
        await commit(job, true)
        return { status: 'applied' }
    } catch (err) {
        if (isAuthBlockedError(err)) throw err
        return { status: 'failed', reason: describeEnrichError(err) }
    }
}

/**
 * 应用 / 放弃挂起的补全。
 * apply=false 时什么都不写，只清状态 —— 用户看到是别人的资料时用这条退出。
 */
export async function applyEnrich(options: { apply?: boolean; includeAvatar?: boolean } = {}): Promise<{ applied: boolean; state: EnrichState }> {
    const job = pending
    if (!job) {
        if (state.error) return { applied: false, state: getEnrichState() }
        throw new Error('没有待确认的补全结果')
    }
    pending = null
    state.waiting = false
    state.preview = null

    if (options.apply === false) {
        state.finishedAt = Date.now()
        state.progress = 100
        state.stage = '已放弃'
        return { applied: false, state: getEnrichState() }
    }

    await commit(job, options.includeAvatar !== false)
    state.finishedAt = Date.now()
    if (!state.error) state.progress = 100
    return { applied: true, state: getEnrichState() }
}

/** 启动补全；已有任务在跑时直接返回现状 */
export function startEnrich(actorId: number): { started: boolean; msg?: string; state: EnrichState } {
    if (state.running) return { started: false, msg: '正在补全中，请等这次结束', state: getEnrichState() }
    if (state.waiting) return { started: false, msg: '上一次补全还在等确认', state: getEnrichState() }
    if (!getActorById(actorId)) return { started: false, msg: '演员不存在', state: getEnrichState() }

    pending = null
    state = { ...idleState(), running: true, actorId, startedAt: Date.now(), stage: '准备中', progress: 2 }
    void (async () => {
        try {
            await execute(actorId)
        } catch (err) {
            state.error = describeEnrichError(err)
        } finally {
            state.running = false
            state.finishedAt = Date.now()
            // 失败时保留出错时的进度，成功（含等待确认）才补到 100
            if (!state.error && !state.waiting) state.progress = 100
        }
    })()
    return { started: true, state: getEnrichState() }
}
