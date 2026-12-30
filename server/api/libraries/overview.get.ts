/** 库总览：每个库的封面拼贴、条目数与最近入库时间。 */
import { getDb } from '../../db/index.ts'
import { listLibraries } from '../../db/libraries.ts'

interface CoverRow {
    id: string
    uid: number | null
    uncensored: number
    has_poster: number
    has_fanart: number
}

export default defineEventHandler(() => {
    const db = getDb()
    const libraries = listLibraries()

    const list = libraries.map((library) => {
        // 优先取有图的条目；没有图就退回最新入库的几条，卡片至少不会空着
        const covers = db
            .prepare(
                `SELECT id, uid, uncensored, has_poster, has_fanart FROM items
                 WHERE library_id = ? AND (has_poster = 1 OR has_fanart = 1)
                 ORDER BY added_at DESC
                 LIMIT 4`
            )
            .all(library.id) as unknown as CoverRow[]
        const fallback = covers.length
            ? []
            : (db
                  .prepare(
                      `SELECT id, uid, uncensored, has_poster, has_fanart FROM items
                       WHERE library_id = ?
                       ORDER BY added_at DESC
                       LIMIT 4`
                  )
                  .all(library.id) as unknown as CoverRow[])

        const latest = db.prepare('SELECT MAX(added_at) AS latest FROM items WHERE library_id = ?').get(library.id) as unknown as { latest: number | null }

        return {
            ...library,
            // 带上图片类型，导航下拉可以直接挑能用的那张，不用先 404 再回退
            covers: (covers.length ? covers : fallback).map((row) => ({
                id: row.id,
                uid: Number(row.uid) || 0,
                uncensored: Boolean(row.uncensored),
                hasFanart: row.has_fanart === 1,
                hasPoster: row.has_poster === 1
            })),
            latestAt: latest?.latest || 0
        }
    })

    return { list }
})
