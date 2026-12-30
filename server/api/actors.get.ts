/**
 * 演员列表：直接按档案 + item_actors 统计，不再靠名字全量扫影片。
 * 同名允许，列表按「归一后的名字」去重，只留资料最全的一条当主档。
 * 支持排序（影片数 / 姓名）与年龄、身高区间筛选。
 */
import { listActorRows } from '../db/actors.ts'
import { actorNameKey, loadActorWorkCounts } from '../db/itemActors.ts'
import { indexActorAvatars, findActorAvatarInIndex } from '../service/scrape/8.extras.ts'
import { getDb } from '../db/index.ts'

export interface ActorSummary {
    id: number
    name: string
    count: number
    aliasCount: number
    avatar: string
    hasProfile: boolean
    latest: number
    favorite: boolean
    height: number | null
    age: number | null
}

/** 解析查询里的整数区间；空串 / 非数字返回 null */
const toInt = (value: unknown): number | null => {
    if (value === undefined || value === null || value === '') return null
    const n = Number(value)
    return Number.isFinite(n) ? Math.trunc(n) : null
}

/** 由生日推算周岁；生日缺失或无法解析返回 null */
const ageOf = (birthday: string | null): number | null => {
    if (!birthday) return null
    const birth = new Date(birthday)
    if (Number.isNaN(birth.getTime())) return null
    const now = new Date()
    let age = now.getFullYear() - birth.getFullYear()
    const monthDiff = now.getMonth() - birth.getMonth()
    if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birth.getDate())) age--
    return age >= 0 ? age : null
}

/** 单页条数上限：演员墙一页不堆太多，翻页比长滚动稳 */
const MAX_PAGE_SIZE = 120

export default defineEventHandler(async (event) => {
    const counts = loadActorWorkCounts(getDb())
    const query = getQuery(event)
    const favoriteOnly = Boolean(query.favoriteOnly)
    const sortBy = query.sort === 'name' ? 'name' : 'count'
    const ageMin = toInt(query.ageMin)
    const ageMax = toInt(query.ageMax)
    const heightMin = toInt(query.heightMin)
    const heightMax = toInt(query.heightMax)
    const page = Math.max(1, Number(query.page) || 1)
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(query.pageSize) || 48))
    const rows = listActorRows()
    // 头像目录一次性扫成索引，避免下面逐位演员重复 existsSync
    const avatarIndex = await indexActorAvatars()

    // 同一个人可能有多条档案（扫描按作品写法建的、补全改名留下的）：按 key 归组挑主档
    const groups = new Map<string, typeof rows>()
    for (const row of rows) {
        const key = actorNameKey(row.name)
        groups.set(key, [...(groups.get(key) || []), row])
    }

    const list: ActorSummary[] = []
    for (const group of groups.values()) {
        const keeper = [...group].sort((a, b) => score(b) - score(a) || a.id - b.id)[0]
        if (!keeper) continue
        if (favoriteOnly && !keeper.favorite) continue

        const age = ageOf(keeper.birthday)
        const height = keeper.height
        // 区间筛选：缺该字段的演员在设置了对应区间时被排除
        if (ageMin !== null && (age === null || age < ageMin)) continue
        if (ageMax !== null && (age === null || age > ageMax)) continue
        if (heightMin !== null && (height === null || height < heightMin)) continue
        if (heightMax !== null && (height === null || height > heightMax)) continue

        const stat = counts.get(keeper.id) || { count: 0, latest: 0 }
        const file = findActorAvatarInIndex(avatarIndex, keeper.id, keeper.name)
        list.push({
            id: keeper.id,
            name: keeper.name,
            count: stat.count,
            aliasCount: keeper.aliases.length,
            avatar: file ? `/api/image/actor?sm=1&id=${keeper.id}&name=${encodeURIComponent(keeper.name)}` : '',
            hasProfile: Boolean(keeper.birthday || keeper.height || keeper.cup || keeper.bio),
            latest: stat.latest,
            favorite: keeper.favorite,
            height,
            age
        })
    }

    if (sortBy === 'name') {
        list.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id)
    } else {
        list.sort((a, b) => b.count - a.count || b.latest - a.latest)
    }

    const total = list.length
    const start = (page - 1) * pageSize
    const pageList = list.slice(start, start + pageSize)
    return {
        list: pageList,
        total,
        page,
        pageSize,
        withAvatar: list.filter((item) => item.avatar).length
    }
})

/** 资料充实度：同组里挑主档用 */
const score = (row: ReturnType<typeof listActorRows>[number]): number =>
    [row.birthday, row.zodiac, row.height, row.cup, row.bust, row.waist, row.hips, row.bio, row.avatar].filter(Boolean).length + row.aliases.length + row.feature.length
