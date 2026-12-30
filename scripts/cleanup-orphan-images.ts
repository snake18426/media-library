/**
 * 清理派生缓存目录里的孤儿文件。
 *
 * 目录（新布局，data/thumbs/ 下）：
 *  - movie/  影片海报/背景小图，文件名 <id>-<poster|fanart>.<ext>
 *  - frame/  播放进度帧，文件名 <id>-<part>.jpg（配套 <id>-<part>.json）
 *  - actor/  演员头像小图，文件名 <actorId>-<名字>_sm.<ext>
 *
 * 两类残留：
 * 1. id 前缀但对应影片 / 演员已不在库中（删除 / 合并后留下的）；
 * 2. 32 位 MD5 前缀：早期版本按文件指纹命名，现行读取只按 id 取名，永远不会再被读到。
 *
 * 用法（项目根目录，默认 dry-run 只统计）：
 *   bun run scripts/cleanup-orphan-images.ts            # 预览将清理的文件
 *   bun run scripts/cleanup-orphan-images.ts --apply   # 真正删除
 */
import { readdir, unlink } from 'fs/promises'
import { join } from 'path'
import { getDb, dataDir } from '../server/db/index.ts'

const apply = process.argv.includes('--apply')
const idRe = /^(\d+)-/
const md5Re = /^[A-Fa-f0-9]{32}-/

const thumbsRoot = join(dataDir, 'thumbs')
const movieDir = join(thumbsRoot, 'movie')
const frameDir = join(thumbsRoot, 'frame')
const actorDir = join(thumbsRoot, 'actor')

interface Victim {
    dir: string
    name: string
    reason: 'orphan' | 'legacy-md5'
}

const collect = async (dir: string, ids: Set<string>): Promise<Victim[]> => {
    const out: Victim[] = []
    const entries = await readdir(dir, { withFileTypes: true }).catch((): { name: string; isDirectory: () => boolean }[] => [])
    for (const e of entries) {
        if (e.isDirectory()) continue
        const name = e.name
        const stem = name.slice(0, name.lastIndexOf('.'))
        if (md5Re.test(stem)) {
            out.push({ dir, name, reason: 'legacy-md5' })
            continue
        }
        const m = stem.match(idRe)
        if (m && !ids.has(m[1])) out.push({ dir, name, reason: 'orphan' })
    }
    return out
}

const main = async (): Promise<void> => {
    const db = getDb()
    const movieIds = new Set(db.prepare('SELECT id FROM items').all().map((row: { id: unknown }) => String(row.id)))
    const actorIds = new Set(db.prepare('SELECT id FROM actors').all().map((row: { id: unknown }) => String(row.id)))

    const victims = [
        ...(await collect(movieDir, movieIds)),
        ...(await collect(frameDir, movieIds)),
        ...(await collect(actorDir, actorIds)),
    ]
    const orphan = victims.filter((v) => v.reason === 'orphan').length
    const legacy = victims.filter((v) => v.reason === 'legacy-md5').length

    console.log(`影片 ${movieIds.size} 部 / 演员 ${actorIds.size} 位；待清理孤儿 ${orphan} 个，MD5 历史残留 ${legacy} 个，共 ${victims.length} 个`)
    for (const v of victims.slice(0, 30)) console.log(`  [${v.reason}] ${join(v.dir, v.name)}`)
    if (victims.length > 30) console.log(`  … 其余 ${victims.length - 30} 个略`)

    if (!apply) {
        console.log('dry-run：未删除。确认无误后加 --apply 真正清理。')
        return
    }

    let deleted = 0
    for (const v of victims) {
        await unlink(join(v.dir, v.name)).catch((): void => undefined)
        deleted++
    }
    console.log(`已删除 ${deleted} 个缓存文件。`)
}

void main()
