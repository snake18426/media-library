/**
 * 单部影片：按 id 在两个桶里查，返回影片 + 所属库 + 同库相关推荐。
 *
 * 注意：扫描分桶按「库类型」（kind）强制归桶，而条目的 `uncensored` 标记只反映
 * 番号特征 —— 国产、探花这类没有番号的库，库里 500 多部条目的 uncensored 全是 false，
 * 却都在 uncensored 桶里。所以挑相关推荐只能按 libraryId 归属，不能用 uncensored 反推桶，
 * 否则「更多来自『国产剧情』」会混进有码库的片子。
 */
import { globalState } from '../../libs/globalState.ts'
import { getLibrary } from '../../db/libraries.ts'
import { findMovieByRef } from '../../libs/findMovie.ts'
import { getDb } from '../../db/index.ts'
import { loadItemActors, loadItemIdsForActors } from '../../db/itemActors.ts'
import { actorSynonyms, canonicalActor } from '../../db/actors.ts'

/** 刮削时会把「系列:xxx / 发行商:xxx」这类元数据塞进 genres，算相似度时要排除，否则同发行商会把结果刷屏 */
const isRealGenre = (genre: string): boolean => Boolean(genre) && !/[:：]/.test(genre)

const RELATED_SIZE = 10
const SIMILAR_SIZE = 10

/** 随机取 n 条（Fisher-Yates 前 n 位，避免整表排序） */
const sample = <T>(pool: T[], size: number): T[] => {
    const list = [...pool]
    const count = Math.min(size, list.length)
    for (let index = 0; index < count; index++) {
        const pick = index + Math.floor(Math.random() * (list.length - index))
        ;[list[index], list[pick]] = [list[pick], list[index]]
    }
    return list.slice(0, count)
}

/** 同一部影片可能在两个桶各有一条历史数据，展示前按 id 兜底去重；同番号的不同条目是真的两部，保留 */
const dedupeForDisplay = (items: MovieListItem[]): MovieListItem[] => {
    const seenIds = new Set<string>()
    return items.filter((item) => {
        if (seenIds.has(item.id)) return false
        seenIds.add(item.id)
        return true
    })
}

export default defineEventHandler((event) => {
    const key = String(getQuery(event).key || '')
    if (!key) {
        setResponseStatus(event, 400)
        return useErrorRes('缺少影片 id')
    }

    // key 可能是 uid（新链接）或 md5（旧链接）
    const movie = findMovieByRef(key)
    if (!movie) {
        setResponseStatus(event, 404)
        return useErrorRes('影片不存在，可能已被重新扫描')
    }

    const library = movie.libraryId ? getLibrary(movie.libraryId) : null

    // 两个桶合并去重：mixed 库的条目会按自身编码散落在两个桶里
    const seen = new Set<string>()
    const others: MovieListItem[] = []
    for (const item of globalState.movies) {
        if (item.id === key || seen.has(item.id)) continue
        seen.add(item.id)
        others.push(item)
    }

    /*
     * 同演员其他影片：最多 10 部。优先走 item_actors 关联表的 actor_id 取片 ——
     * 演员改名 / 合并只动 actor_id，不受署名写法（繁简、别名）影响，和演员页的作品列表一致。
     * 关联表没绑上的老数据，退回按署名 + 别名名字匹配；再没有就落同库 / 同类型兜底。
     */
    const db = getDb()
    const actorNames = (movie.actors || []).filter(Boolean)
    const ownActorIds = [...new Set(loadItemActors(db, movie.id).map((actor) => actor.actorId).filter(Boolean))]
    let related: MovieListItem[]
    let relatedKind: 'actors' | 'library' | 'sameType'
    let actorPoolIds: string[] = []

    const collectByActor = (pool: MovieListItem[]): Map<string, MovieListItem> => {
        const picked = new Map<string, MovieListItem>()
        for (const item of sample(pool, RELATED_SIZE)) picked.set(item.id, item)
        return picked
    }

    if (ownActorIds.length) {
        const linkedIds = new Set(loadItemIdsForActors(db, ownActorIds))
        const picked = collectByActor(others.filter((item) => linkedIds.has(item.id)))
        // 整个同演员候选池都记下来：你可能也喜欢要避开，免得同一部影片在两个板块间来回跳
        actorPoolIds = [...picked.keys()]
        related = sample([...picked.values()], RELATED_SIZE)
        relatedKind = 'actors'
    } else if (actorNames.length) {
        const perActorSize = actorNames.length === 1 ? 5 : 3
        const picked = new Map<string, MovieListItem>()
        for (const name of actorNames) {
            const names = new Set(actorSynonyms(canonicalActor(name)))
            const pool = others.filter((item) => (item.actors || []).some((credit) => names.has(credit)))
            for (const item of sample(pool, perActorSize)) {
                if (!picked.has(item.id)) picked.set(item.id, item)
            }
        }
        actorPoolIds = [...picked.keys()]
        related = sample([...picked.values()], RELATED_SIZE)
        relatedKind = 'actors'
    } else {
        const inLibrary = movie.libraryId ? others.filter((item) => item.libraryId === movie.libraryId) : []
        // 同库有货就只出同库；没归属的老数据退回「有码/无码相同」的片子
        relatedKind = inLibrary.length ? 'library' : 'sameType'
        const pool = relatedKind === 'library' ? inLibrary : others.filter((item) => Boolean(item.uncensored) === Boolean(movie.uncensored))
        related = sample(pool, RELATED_SIZE)
    }

    /*
     * 你可能也喜欢：按 系列 → 导演 → 标签 → 年份 依次分层取，每层随机，
     * 补满 10 部为止。凑不齐就少显示几部，一层都命不中时前端整个模块隐藏。
     */
    const genres = new Set((movie.genres || []).filter(isRealGenre))
    const year = /^(\d{4})/.exec(movie.releaseDate || '')?.[1] || ''
    const shown = new Set([...related.map((item) => item.id), ...actorPoolIds, key])
    const yearOf = (item: MovieListItem): string => /^(\d{4})/.exec(item.releaseDate || '')?.[1] || ''
    const layers: ((item: MovieListItem) => boolean)[] = [
        (item) => Boolean(movie.series) && item.series === movie.series,
        (item) => Boolean(movie.director) && item.director === movie.director,
        (item) => (item.genres || []).some((genre) => genres.has(genre)),
        (item) => Boolean(year) && yearOf(item) === year
    ]
    const similarItems: MovieListItem[] = []
    for (const match of layers) {
        if (similarItems.length >= SIMILAR_SIZE) break
        const pool = others.filter((item) => !shown.has(item.id) && !similarItems.some((picked) => picked.id === item.id) && match(item))
        similarItems.push(...sample(pool, SIMILAR_SIZE - similarItems.length))
    }

    return {
        movie,
        library: library ? { id: library.id, name: library.name } : null,
        related: dedupeForDisplay(related),
        relatedKind,
        similar: dedupeForDisplay(similarItems)
    }
})
