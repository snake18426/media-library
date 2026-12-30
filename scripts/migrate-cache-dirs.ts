/**
 * 一次性迁移：把派生缓存归拢到 data/thumbs/ 下。
 *
 * 旧布局：
 *  - data/thumbs/           影片海报/背景小图（平铺）
 *  - data/actors/*_sm.*     演员头像小图（和原图混放）
 *  - data/frames/           播放进度抽帧（一部片累积多张，按进度点/宽度/分集命名）
 *
 * 新布局：
 *  - data/thumbs/movie/     影片海报/背景小图
 *  - data/thumbs/actor/     演员头像小图
 *  - data/thumbs/frame/     播放进度帧（每片每分集一张，运行时重建）
 *
 * 说明：旧 frames 是纯再生缓存，直接清空，下次打开历史时按需重建；不做逐张搬迁。
 *
 * 用法（项目根目录，默认 dry-run 只统计）：
 *   bun run scripts/migrate-cache-dirs.ts            # 预览
 *   bun run scripts/migrate-cache-dirs.ts --apply    # 真正搬移/清理
 */
import { mkdir, readdir, rename, rm, stat, unlink } from 'fs/promises'
import { join } from 'path'
import { dataDir } from '../server/db/index.ts'

const apply = process.argv.includes('--apply')

const thumbsRoot = join(dataDir, 'thumbs')
const movieDir = join(thumbsRoot, 'movie')
const actorDir = join(thumbsRoot, 'actor')
const legacyFramesDir = join(dataDir, 'frames')
const actorsDir = join(dataDir, 'actors')

const posterFanartRe = /^(\d+)-(poster|fanart)\.(webp|jpg|jpeg|png)$/i
const md5Re = /^[A-Fa-f0-9]{32}-/
const actorSmRe = /_sm\.(webp|jpg|jpeg|png)$/i

interface MovePlan {
    from: string
    to: string
}

const listFiles = async (dir: string): Promise<string[]> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch((): { name: string; isDirectory: () => boolean }[] => [])
    return entries.filter((e) => !e.isDirectory()).map((e) => e.name)
}

const main = async (): Promise<void> => {
    const moves: MovePlan[] = []
    const dropped: string[] = []

    // 1. 旧平铺 thumbs → thumbs/movie；MD5 前缀的历史残留直接清掉（再生缓存）
    for (const name of await listFiles(thumbsRoot)) {
        if (md5Re.test(name)) {
            dropped.push(join(thumbsRoot, name))
            continue
        }
        if (!posterFanartRe.test(name)) continue
        moves.push({ from: join(thumbsRoot, name), to: join(movieDir, name) })
    }

    // 2. actors 里的 _sm 小图 → thumbs/actor
    for (const name of await listFiles(actorsDir)) {
        if (!actorSmRe.test(name)) continue
        moves.push({ from: join(actorsDir, name), to: join(actorDir, name) })
    }

    // 3. 旧 frames 目录整体清空（再生缓存）
    for (const name of await listFiles(legacyFramesDir)) dropped.push(join(legacyFramesDir, name))

    console.log(`搬迁 ${moves.length} 个（影片小图 / 演员小图）；清空旧 frames ${dropped.length} 张`)
    for (const m of moves.slice(0, 20)) console.log(`  move ${m.from} -> ${m.to}`)
    if (moves.length > 20) console.log(`  … 其余 ${moves.length - 20} 个略`)
    for (const f of dropped.slice(0, 10)) console.log(`  drop ${f}`)
    if (dropped.length > 10) console.log(`  … 其余 ${dropped.length - 10} 个略`)

    if (!apply) {
        console.log('dry-run：未改动。确认无误后加 --apply 真正执行。')
        return
    }

    await mkdir(movieDir, { recursive: true })
    await mkdir(actorDir, { recursive: true })

    let moved = 0
    for (const m of moves) {
        const targetExists = await stat(m.to).catch((): null => null)
        if (targetExists) {
            await unlink(m.from).catch((): void => undefined)
            continue
        }
        await rename(m.from, m.to).catch((err: unknown) => {
            console.warn(`搬迁失败 ${m.from}：${err instanceof Error ? err.message : err}`)
        })
        moved++
    }

    let droppedCount = 0
    for (const f of dropped) {
        await unlink(f).catch((): void => undefined)
        droppedCount++
    }
    // 空目录顺手删掉
    await rm(legacyFramesDir, { recursive: true, force: true }).catch((): void => undefined)

    console.log(`完成：搬迁 ${moved} 个，清空旧帧 ${droppedCount} 张。`)
}

void main()
