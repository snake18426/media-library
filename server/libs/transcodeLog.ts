/**
 * 转码会话日志：每次转码尝试把请求参数、完整 ffmpeg 命令和 stderr 落盘，
 * 方便排查硬件编码失败 / 回退 CPU / 卡顿等问题。
 *
 * 日志落在 dataDir/logs/transcode/，随数据卷持久化；只保留最近 MAX_LOG_FILES 个文件。
 */
import { createWriteStream } from 'node:fs'
import { mkdir, readdir, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { dataDir } from '../db/index.ts'

const logDir = path.join(dataDir, 'logs', 'transcode')
const MAX_LOG_FILES = 100

export interface TranscodeLogger {
    /** 日志文件绝对路径 */
    file: string
    /** 写一行带时间戳的说明 */
    line: (message: string) => void
    /** 原样写 ffmpeg 输出片段 */
    raw: (chunk: Buffer | string) => void
    /** 写一段分节标题 */
    section: (title: string) => void
    /** 结束写入并刷新关闭文件 */
    close: (reason?: string) => void
}

const stamp = (): string => new Date().toISOString()

/** 只保留最新的若干份日志，避免长期运行把磁盘写满 */
async function pruneOldLogs(): Promise<void> {
    try {
        const names = (await readdir(logDir)).filter((name) => name.endsWith('.log'))
        if (names.length <= MAX_LOG_FILES) return
        const entries = await Promise.all(
            names.map(async (name) => {
                const file = path.join(logDir, name)
                const info = await stat(file).catch(() => null)
                return { file, mtime: info?.mtimeMs || 0 }
            })
        )
        entries.sort((a, b) => b.mtime - a.mtime)
        for (const entry of entries.slice(MAX_LOG_FILES)) await unlink(entry.file).catch(() => undefined)
    } catch {
        // 清理失败不影响转码
    }
}

/** 创建一份转码日志；任何文件错误都降级为空操作，不影响播放 */
export async function createTranscodeLogger(meta: {
    sessionId: string
    movieKey: string
    movieId?: string | number
    title: string
    partLabel: string
    quality: string
    height: number
}): Promise<TranscodeLogger> {
    try {
        await mkdir(logDir, { recursive: true })
        const file = path.join(logDir, `${stamp().replace(/[:.]/g, '-')}-${meta.sessionId.slice(0, 8)}.log`)
        const stream = createWriteStream(file, { flags: 'a' })
        stream.on('error', () => undefined)
        let closed = false

        const write = (text: string): void => {
            if (closed || stream.destroyed) return
            stream.write(text)
        }

        write(`[${stamp()}] 转码会话开始\n`)
        write(`session: ${meta.sessionId}\n`)
        write(`movie: ${meta.title} (key=${meta.movieKey}, id=${meta.movieId ?? ''})\n`)
        write(`part: ${meta.partLabel} | quality: ${meta.quality} | height: ${meta.height || 'original'}\n`)
        void pruneOldLogs()

        return {
            file,
            line: (message: string): void => write(`[${stamp()}] ${message}\n`),
            raw: (chunk: Buffer | string): void => write(chunk.toString()),
            section: (title: string): void => write(`\n[${stamp()}] === ${title} ===\n`),
            close: (reason = '会话结束'): void => {
                if (closed) return
                write(`\n[${stamp()}] ${reason}\n`)
                closed = true
                stream.end()
            }
        }
    } catch {
        return {
            file: '',
            line: () => undefined,
            raw: () => undefined,
            section: () => undefined,
            close: () => undefined
        }
    }
}
