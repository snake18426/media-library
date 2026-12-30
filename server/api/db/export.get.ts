/**
 * 数据库备份导出：VACUUM INTO 生成一致性快照后作为附件下载。
 *
 * 不能直接拷贝主库文件：WAL 模式下最新数据还在 -wal 里，直接复制可能拿到
 * 不一致的旧副本。VACUUM INTO 会把当前已提交的数据整理成一个干净的新库文件。
 */
import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { getDb } from '../../db/index.ts'
import { useErrorRes } from '../../utils/response.ts'

const pad = (n: number): string => String(n).padStart(2, '0')

export default defineEventHandler(async (event) => {
    const db = getDb()
    const dir = await mkdtemp(join(tmpdir(), 'media-library-db-'))
    const snapshot = join(dir, 'library.db')
    try {
        const now = new Date()
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
        const fileName = `library-${stamp}.db`

        // VACUUM INTO 的目标文件名是字符串字面量；路径来自 os.tmpdir()，转义单引号兜底
        const escaped = snapshot.replace(/'/g, "''")
        db.exec(`VACUUM INTO '${escaped}'`)

        const buffer = await readFile(snapshot)
        setHeader(event, 'Content-Type', 'application/octet-stream')
        setHeader(event, 'Content-Disposition', `attachment; filename="${fileName}"`)
        setHeader(event, 'Content-Length', String(buffer.length))
        setHeader(event, 'Cache-Control', 'no-store')
        return buffer
    } catch (err) {
        setResponseStatus(event, 500)
        return useErrorRes(`导出数据库失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => {
            /* 临时目录清理失败不影响导出 */
        })
    }
})
