/** 库完整性核对：缺失条目与磁盘孤儿文件识别。 */
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-integrity-'))
process.env.NUXT_DB_PATH = join(root, 'library.db')

const { closeDb, getDb } = await import('../server/db/index.ts')
const { upsertItem } = await import('../server/db/items.ts')
const { createLibrary } = await import('../server/db/libraries.ts')
const { runIntegrityCheck } = await import('../server/service/jobs/integrity.ts')

beforeAll(() => {
    closeDb()
    getDb()
})

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

describe('runIntegrityCheck', () => {
    it('识别文件缺失的条目，并找出目录下未被引用的视频文件', async () => {
        const library = createLibrary({ name: '完整性库', folder: root })
        // 一条文件还在
        const existingFile = join(root, 'existing.mp4')
        writeFileSync(existingFile, 'x')
        const presentItem = {
            id: 'present',
            libraryId: library.id,
            filePath: existingFile,
            folder: root,
            sourceFolder: root,
            title: '在库',
            code: 'EXIST-1'
        } as MovieListItem
        upsertItem(presentItem)

        // 一条文件已被删掉
        const goneItem = {
            id: 'gone',
            libraryId: library.id,
            filePath: join(root, 'gone.mp4'),
            folder: root,
            sourceFolder: root,
            title: '丢失',
            code: 'GONE-1'
        } as MovieListItem
        upsertItem(goneItem)

        // 目录下一个没入库的视频文件
        const orphanFile = join(root, 'orphan.mkv')
        writeFileSync(orphanFile, 'y')

        const result = await runIntegrityCheck(() => false)

        expect(result.checked).toBe(2)
        expect(result.present).toBe(1)
        expect(result.missing).toHaveLength(1)
        expect(result.missing[0].id).toBe(goneItem.id)
        expect(result.orphans).toHaveLength(1)
        expect(result.orphans[0]).toBe(orphanFile)
        expect(library.id).toBeGreaterThan(0)
    })
})
