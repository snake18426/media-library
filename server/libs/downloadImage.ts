/** 图片下载：携带 Referer / User-Agent，返回 Buffer。 */
import axios from 'axios'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/86.0.4240.198 Safari/537.36'
const execFileAsync = promisify(execFile)

/**
 * 校正 Referer。
 * 多源合并后 sourceUrl 可能来自另一个站点（例如资料取自 JAVDB、图片取自 JAVBUS），
 * 跨站 Referer 会被防盗链判 403，因此只在「Referer 与图片不同站」时退回图片自身域名。
 * 同站（含子域，如 dmm.co.jp 与 awsimgsrc.dmm.co.jp）保持调用方给的值。
 */
export function resolveReferer(downloadUrl: string, referer: string): string {
    try {
        const target = new URL(downloadUrl)
        if (referer) {
            const given = new URL(referer)
            const sameSite = given.host === target.host || target.host.endsWith(`.${given.host}`) || given.host.endsWith(`.${target.host}`)
            if (sameSite) return referer
        }
        return `${target.origin}/`
    } catch {
        // 地址不是合法 URL 时保持原样，交给请求本身报错
        return referer
    }
}

/** axios 被图床的 TLS 指纹 / 403 拦住时，用系统 curl 再试一次（-f 让 404/403 直接失败，避免把错误页当图片） */
async function downloadWithCurl(downloadUrl: string, referer: string): Promise<Buffer | null> {
    const args = ['-sS', '-f', '-L', '--compressed', '--max-time', '20', '-A', userAgent, '-H', `Referer: ${referer}`, downloadUrl]
    try {
        const { stdout } = await execFileAsync('curl', args, { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024, timeout: 25_000, windowsHide: true })
        const buffer = Buffer.isBuffer(stdout) ? stdout : Buffer.from(String(stdout || ''))
        return buffer.length ? buffer : null
    } catch {
        return null
    }
}

/**
 * @param {string} 下载地址 下载地址
 * @param {string} Referer Referer（与图片不同域时会自动换成图片所在站点）
 * @returns {Promise<Buffer>|null}
 * */
export async function downloadImage(downloadUrl: string, Referer: string): Promise<Buffer | null> {
    const referer = resolveReferer(downloadUrl, Referer)
    try {
        const response = await axios.get(downloadUrl, {
            headers: {
                Referer: referer,
                'User-Agent': userAgent
            },
            responseType: 'arraybuffer', // 关键：直接返回 buffer 数据
            timeout: 15000 // 部分图床较慢，10 秒容易误判失败
        })
        if (response.status === 200) {
            return Buffer.from(response.data)
        }
    } catch (err) {
        console.warn(`图片下载失败，改用 curl 重试：${err instanceof Error ? err.message : String(err)}`)
    }
    return downloadWithCurl(downloadUrl, referer)
}
