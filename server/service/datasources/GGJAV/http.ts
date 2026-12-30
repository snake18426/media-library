/** GGJAV 抓取通道：curl 优先、内置请求兜底，识别 Cloudflare 验证页。 */
import { $fetch } from 'ofetch'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const MAX_BUFFER = 12 * 1024 * 1024
const STATUS_MARKER = '\n__GGJAV_HTTP_STATUS__:'

export class GgjavBlockedError extends Error {
    constructor(message = 'GGJAV 返回了 Cloudflare 验证页') {
        super(message)
        this.name = 'GgjavBlockedError'
    }
}

async function fetchWithCurl(url: string, headers: Record<string, string>): Promise<{ html: string; status: number } | null> {
    const args = ['-sS', '-L', '--compressed', '--max-time', '30', '-w', `${STATUS_MARKER}%{http_code}`]
    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() === 'user-agent') args.push('-A', value)
        else args.push('-H', `${key}: ${value}`)
    }
    args.push(url)
    try {
        const { stdout } = await execFileAsync('curl', args, { maxBuffer: MAX_BUFFER, timeout: 35_000, windowsHide: true })
        const raw = String(stdout || '')
        const index = raw.lastIndexOf(STATUS_MARKER)
        if (index < 0) return { html: raw, status: 200 }
        return { html: raw.slice(0, index), status: Number(raw.slice(index + STATUS_MARKER.length)) || 0 }
    } catch (err) {
        console.warn(`[GGJAV] curl 抓取失败，改用内置请求：${err instanceof Error ? err.message.slice(0, 120) : err}`)
        return null
    }
}

export async function fetchPage(url: string, headers: Record<string, string>): Promise<string> {
    const viaCurl = await fetchWithCurl(url, headers)
    if (viaCurl) {
        if (viaCurl.status === 403 || viaCurl.status === 429 || viaCurl.status === 503) throw new GgjavBlockedError(`GGJAV 返回 ${viaCurl.status}`)
        if (viaCurl.status >= 500) throw new Error(`GGJAV 返回 ${viaCurl.status}`)
        return viaCurl.html
    }
    try {
        return ((await $fetch(url, { headers })) as string) || ''
    } catch (err) {
        const status = Number((err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode ?? 0)
        if (status === 403 || status === 429 || status === 503) throw new GgjavBlockedError(`GGJAV 返回 ${status}`)
        return ''
    }
}

export const isChallengePage = (html: string): boolean => html.includes('Just a moment') || html.includes('cf-challenge')
