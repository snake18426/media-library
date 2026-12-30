/**
 * 重建演员头像小图（_sm）。
 *
 * 背景：列表卡片封面宽度调到 180 后，旧的 128 宽小图会被拉伸模糊；
 * ensureActorThumb 只按 mtime 判断是否需要重建，不会因为宽度变化自动重生成，
 * 所以需要先删掉旧小图再按当前宽度（ACTOR_THUMB_WIDTH）重跑一次。
 *
 * 用法（项目根目录）：
 *   bun run scripts/rebuild-actor-thumbs.ts          # 重建全部演员小图
 *   bun run scripts/rebuild-actor-thumbs.ts --dry     # 只统计，不落盘
 */
import { readdir, unlink, stat } from 'fs/promises'
import { join } from 'path'
import { dataDir } from '../server/db/index.ts'
import { actorThumbPath, legacyActorThumbPath, ensureActorThumb } from '../server/service/thumbs.ts'

const actorDir = join(dataDir, 'actors')
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i
const dryRun = process.argv.includes('--dry')

const isOriginal = (name: string): boolean => {
    if (!IMAGE_EXT.test(name)) return false
    const stem = name.slice(0, name.lastIndexOf('.'))
    return !stem.endsWith('_sm')
}

const main = async (): Promise<void> => {
    const entries = await readdir(actorDir).catch((err: unknown) => {
        console.error(`头像目录不存在或读不到：${err instanceof Error ? err.message : err}`)
        process.exit(1)
        return []
    })

    const originals = entries.filter(isOriginal)
    let rebuilt = 0
    let skipped = 0

    for (const name of originals) {
        const original = join(actorDir, name)
        const info = await stat(original).catch(() => null)
        if (!info || info.size === 0) {
            skipped++
            continue
        }

        // 清掉旧宽度的小图（新/旧布局、webp / jpg 两种历史格式都删）
        if (!dryRun) {
            for (const ext of ['.webp', '.jpg']) {
                await unlink(actorThumbPath(original, ext)).catch((): void => undefined)
                await unlink(legacyActorThumbPath(original, ext)).catch((): void => undefined)
            }
            await ensureActorThumb(original)
        }
        rebuilt++
    }

    console.log(`演员原图 ${originals.length} 张，重建小图 ${rebuilt} 张，跳过 ${skipped} 张${dryRun ? '（dry-run，未写盘）' : ''}`)
}

void main()
