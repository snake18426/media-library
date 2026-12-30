/** v27 → v28：条目路径转相对库根目录、清理无归属条目，并把 items.library_id 收紧为 NOT NULL。 */
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, describe, expect, it } from 'bun:test'

const root = mkdtempSync(join(tmpdir(), 'vt-mig28-'))
const dbFile = join(root, 'library.db')
process.env.NUXT_DB_PATH = dbFile

const { closeDb, getDb } = await import('../server/db/index.ts')

afterAll(() => {
    closeDb()
    rmSync(root, { recursive: true, force: true })
})

const rawInsert = (db: DatabaseSync, sql: string, ...params: (string | number | null)[]): void => {
    db.prepare(sql).run(...params)
}

describe('v27 → v28 迁移', () => {
    it('绝对路径转相对、清理无归属条目及其关联，并把 library_id 改成 NOT NULL', () => {
        closeDb()
        // 先用当前版本建出完整表结构，再把 items 改回 v27 的可空外键并写入旧数据
        getDb()
        closeDb()

        const lib1 = join(root, 'lib1')
        const lib2 = join(root, 'lib2')
        const raw = new DatabaseSync(dbFile)
        const columns = raw.prepare('PRAGMA table_info(items)').all() as unknown as { name: string; type: string; notnull: number; dflt_value: string | null }[]
        const defs = columns.map((col) => {
            const parts = [col.name, col.type || 'TEXT']
            if (col.notnull && col.name !== 'library_id') parts.push('NOT NULL')
            if (col.dflt_value !== null && col.name !== 'library_id') parts.push(`DEFAULT ${col.dflt_value}`)
            return parts.join(' ')
        })
        const indexes = (raw.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'items' AND sql IS NOT NULL").all() as unknown as { sql: string }[]).map(
            (row) => row.sql
        )
        raw.exec(`CREATE TABLE items_v27 (${defs.join(', ')}, PRIMARY KEY (id))`)
        raw.exec('DROP TABLE items')
        raw.exec('ALTER TABLE items_v27 RENAME TO items')
        for (const sql of indexes) raw.exec(sql)

        const now = Date.now()
        const insertLib = raw.prepare(
            'INSERT INTO libraries (id, name, folder, display_mode, default_sort, default_order, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        insertLib.run(1, '旧库一', lib1, 'poster', 'code', 'desc', 1, now, now)
        insertLib.run(2, '旧库二', lib2, 'poster', 'code', 'desc', 2, now, now)

        const insertItem = raw.prepare(
            'INSERT INTO items (id, uid, library_id, code, title, source_folder, file_path, folder, added_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        insertItem.run('1', 1, 1, 'ABC-001', '保留一', join(lib1, 'ABC-001'), join(lib1, 'ABC-001', 'ABC-001.mp4'), join(lib1, 'ABC-001'), now, now)
        insertItem.run('2', 2, null, 'ORPH-1', '无归属孤儿', join(root, 'orphan'), join(root, 'orphan', 'orphan.mp4'), join(root, 'orphan'), now, now)
        insertItem.run('3', 3, 2, 'ABC-002', '保留二', join(lib2, 'ABC-002'), join(lib2, 'ABC-002', 'ABC-002.mp4'), join(lib2, 'ABC-002'), now, now)

        const insertFile = raw.prepare('INSERT INTO item_files (item_id, part_index, path) VALUES (?, ?, ?)')
        insertFile.run('1', 0, join(lib1, 'ABC-001', 'ABC-001.mp4'))
        insertFile.run('2', 0, join(root, 'orphan', 'orphan.mp4'))

        raw.prepare('INSERT INTO play_state (item_id, part_index, position, duration, played, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('2', 0, 12, 100, 0, now)
        raw.prepare('INSERT INTO collection_items (collection_id, item_id, created_at) VALUES (?, ?, ?)').run(1, '2', now)
        raw.prepare('INSERT INTO tags (id, name, kind, item_count, updated_at) VALUES (?, ?, ?, ?, ?)').run(1, '剧情', 'genre', 2, now)
        raw.prepare('INSERT INTO item_tags (item_id, tag_id) VALUES (?, ?)').run('1', 1)
        raw.prepare('INSERT INTO item_tags (item_id, tag_id) VALUES (?, ?)').run('2', 1)
        raw.prepare('UPDATE meta SET value = ? WHERE key = ?').run('27', 'schema_version')
        raw.close()

        const db = getDb()
        const version = db.prepare('SELECT value FROM meta WHERE key = ?').get('schema_version') as { value: string }
        expect(Number(version.value)).toBe(28)
        const libraryColumn = (db.prepare('PRAGMA table_info(items)').all() as unknown as { name: string; notnull: number }[]).find((col) => col.name === 'library_id')
        expect(libraryColumn?.notnull).toBe(1)

        const items = db.prepare('SELECT id, library_id, file_path, folder, source_folder FROM items ORDER BY id').all() as unknown as {
            id: string
            library_id: number
            file_path: string
            folder: string
            source_folder: string
        }[]
        expect(items.map((row) => row.id)).toEqual(['1', '3'])
        expect(items[0]).toMatchObject({ library_id: 1, file_path: 'ABC-001/ABC-001.mp4', folder: 'ABC-001', source_folder: 'ABC-001' })
        expect(items[1]).toMatchObject({ library_id: 2, file_path: 'ABC-002/ABC-002.mp4', folder: 'ABC-002', source_folder: 'ABC-002' })

        const files = db.prepare('SELECT item_id, path FROM item_files ORDER BY item_id').all() as unknown as { item_id: string; path: string }[]
        expect(files).toEqual([{ item_id: '1', path: 'ABC-001/ABC-001.mp4' }])
        expect(db.prepare('SELECT COUNT(*) AS c FROM play_state').get()).toEqual({ c: 0 })
        expect(db.prepare('SELECT COUNT(*) AS c FROM collection_items').get()).toEqual({ c: 0 })
        expect(db.prepare('SELECT COUNT(*) AS c FROM item_tags WHERE item_id = ?').get('2')).toEqual({ c: 0 })
        expect(db.prepare('SELECT item_count FROM tags WHERE id = 1').get()).toEqual({ item_count: 1 })

        // 迁移后不能继续写 library_id 为空的条目
        expect(() =>
            rawInsert(
                db,
                'INSERT INTO items (id, uid, library_id, code, added_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
                '4',
                4,
                null,
                'NULL-1',
                Date.now(),
                Date.now()
            )
        ).toThrow()
    })
})
