/** 演员详情：档案 + 作品（按别名归并），供演员页的侧栏/弹窗使用。 */
import { getActorById } from '../db/actors.ts'
import { findActorAvatarById } from '../service/scrape/8.extras.ts'
import { globalState } from '../libs/globalState.ts'
import { loadActorItemIds } from '../db/itemActors.ts'
import { getDb } from '../db/index.ts'

export default defineEventHandler((event) => {
    const id = Number(getQuery(event).id) || 0
    const profile = getActorById(id)
    if (!profile) {
        setResponseStatus(event, 404)
        return useErrorRes('演员不存在')
    }
    const name = profile.name

    /*
     * 作品走 item_actors 关联表（迁移时已回填，之后每次写入都会同步）：
     * 不用再拿名字去全量扫两个桶，也不怕演员改名。
     */
    const linked = new Set(loadActorItemIds(getDb(), profile.id))
    const looked = new Map<string, MovieListItem>()
    for (const item of globalState.movies) {
        if (linked.has(item.id) && !looked.has(item.id)) looked.set(item.id, item)
    }

    const works = [...looked.values()]
        .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
        .map((item) => ({
            uid: item.uid,
            id: item.id,
            code: item.code,
            title: item.title,
            releaseDate: item.releaseDate,
            uncensored: item.uncensored,
            hasPoster: item.hasPoster,
            hasFanart: item.hasFanart
        }))

    const file = findActorAvatarById(profile.id, name)
    return {
        id: profile?.id || id || 0,
        name,
        profile,
        aliases: profile?.aliases || [],
        avatar: file ? `/api/image/actor?id=${profile.id}&name=${encodeURIComponent(name)}&v=${Date.now()}` : '',
        total: works.length,
        works,
        favorite: profile.favorite,
        actorSource: globalState.scrapeSettings.actorSource || 'JAVRATE'
    }
})
