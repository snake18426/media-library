/**
 * 库完整性检查任务。
 *
 * 两类对不上：
 * - missing：库里有条目，但磁盘上的视频文件已经不在（被手动删 / 挪动 / 盘符变化）；
 * - orphans：已注册媒体库目录下有视频文件，但库里没有记录（没扫到 / 被误删条目）。
 *
 * 只读不写：检查结果只进任务日志与 stats，不自动删条目、不自动入库。
 */
import fs from 'fs/promises'
import path from 'path'
import { getDb, getLibraryFolderMap } from '../../db/index.ts'
import { toRuntimePath } from '../../db/pathStore.ts'
import { listLibraries } from '../../db/libraries.ts'
import { logTask } from '../taskContext.ts'

/** 与视频识别保持一致的容器扩展名 */
const VIDEO_EXTS = new Set([
    '.mp4', '.m4v', '.webm', '.mkv', '.avi', '.mov', '.wmv', '.flv',
    '.ts', '.m2ts', '.mpg', '.mpeg', '.rmvb', '.iso'
])

const normalize = (target: string): string => path.resolve(target).replace(/\\/g, '/').toLowerCase()

export interface MissingItem {
    id: string
    code: string
    title: string
    filePath: string
}

export interface IntegrityResult {
    /** 检查的条目数 */
    checked: number
    /** 文件仍在的条目数 */
    present: number
    missing: MissingItem[]
    orphans: string[]
}

interface ItemRow {
    id: string
    library_id: number
    file_path: string
    code: string | null
    title: string | null
}

/** 递归收集目录下的视频文件；遇到不可读目录直接跳过 */
async function walkVideoFiles(root: string, cancelRequested: () => boolean, out: string[]): Promise<void> {
    if (cancelRequested()) return
    let entries: import('node:fs').Dirent[]
    try {
        entries = await fs.readdir(root, { withFileTypes: true })
    } catch {
        return
    }
    for (const entry of entries) {
        if (cancelRequested()) return
        if (entry.name.startsWith('$') || entry.name.startsWith('.')) continue
        const full = path.join(root, entry.name)
        if (entry.isDirectory()) {
            await walkVideoFiles(full, cancelRequested, out)
        } else if (VIDEO_EXTS.has(path.extname(entry.name).toLowerCase())) {
            out.push(full)
        }
    }
}

/** 跑一遍完整性核对，返回缺失条目与孤儿文件明细 */
export async function runIntegrityCheck(cancelRequested: () => boolean): Promise<IntegrityResult> {
    const db = getDb()
    const folders = getLibraryFolderMap(db)
    const rows = (
        db
            .prepare('SELECT id, library_id, file_path, code, title FROM items')
            .all() as unknown as ItemRow[]
    ).map((row) => ({ ...row, file_path: toRuntimePath(row.file_path, folders.get(Number(row.library_id)) || '') }))

    // 主文件 + 分集文件都算作「已被引用」，避免把分集误报成孤儿
    const referenced = new Set<string>()
    for (const row of rows) {
        if (row.file_path) referenced.add(normalize(row.file_path))
    }
    const partRows = db
        .prepare('SELECT f.path AS path, i.library_id AS library_id FROM item_files f JOIN items i ON i.id = f.item_id')
        .all() as unknown as { path: string; library_id: number }[]
    for (const part of partRows) {
        const runtimePath = toRuntimePath(part.path, folders.get(Number(part.library_id)) || '')
        if (runtimePath) referenced.add(normalize(runtimePath))
    }

    const missing: MissingItem[] = []
    let present = 0
    const total = rows.length

    for (const row of rows) {
        if (cancelRequested()) break
        if (!row.file_path) {
            missing.push({ id: row.id, code: row.code || '', title: row.title || '', filePath: '' })
            continue
        }
        try {
            await fs.access(row.file_path)
            present += 1
        } catch {
            missing.push({ id: row.id, code: row.code || '', title: row.title || '', filePath: row.file_path })
        }
    }

    // 孤儿：只在已注册媒体库目录里找，不扫整盘
    const orphans: string[] = []
    const libraries = listLibraries()
    for (const library of libraries) {
        if (cancelRequested()) break
        const files: string[] = []
        await walkVideoFiles(library.folder, cancelRequested, files)
        for (const file of files) {
            if (!referenced.has(normalize(file))) orphans.push(file)
        }
    }

    return { checked: total, present, missing, orphans }
}

/** 任务执行器：核对全程只读，明细写日志，汇总进 task.stats */
export function createIntegrityJob() {
    return async (task: TaskRecord, updateProgress: ProgressUpdater): Promise<void> => {
        logTask('info', '完整性', '开始核对库内条目与磁盘文件')
        const result = await runIntegrityCheck(() => Boolean(task._cancelRequested))

        for (const item of result.missing) {
            logTask('warn', '完整性', `条目文件缺失：${item.code || item.title || item.id} — ${item.filePath}`)
        }
        for (const file of result.orphans) {
            logTask('warn', '完整性', `磁盘孤儿文件：${file}`)
        }

        task.stats = {
            total: result.checked,
            success: result.present,
            failure: result.missing.length + result.orphans.length,
            missing: result.missing,
            orphans: result.orphans
        }
        updateProgress('核对完成', 100)
        logTask(
            'info',
            '完整性',
            `完成：共 ${result.checked} 条 · 文件在 ${result.present} · 缺失 ${result.missing.length} · 孤儿 ${result.orphans.length}`
        )

        // 没有任何对不上时不算失败；有缺失 / 孤儿只在日志里列出，任务本身成功
    }
}
