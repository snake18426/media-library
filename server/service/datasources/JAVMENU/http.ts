/** JAVMENU 抓取通道：curl 优先、内置请求兜底；429 时短暂等待重试一次。 */
import { $fetch } from 'ofetch'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const MAX_BUFFER = 12 * 1024 * 1024
const STATUS_MARKER = '\n__JAVMENU_HTTP_STATUS__:'
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export class JavmenuBlockedError extends Error {
    constructor(message = 'JAVMENU 请求被限制（429 / Cloudflare），请稍后再试') {
        super(message)
        this.name = 'JavmenuBlockedError'
    }
}

export const normalizeJavmenuSite = (siteUrl: string): string => {
    const trimmed = (siteUrl || 'https://javmenu.com/zh').trim().replace(/\/+$/, '')
    try {
        const url = new URL(trimmed)
        const lang = /^\/(zh_TW|zh|en|ja|ko|de|es|fr|ru)(?:\/|$)/.exec(url.pathname)?.[1] || 'zh'
        return `${url.origin}/${lang}`
    } catch {
        return trimmed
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
        console.warn(`[JAVMENU] curl 抓取失败，改用内置请求：${err instanceof Error ? err.message.slice(0, 120) : err}`)
        return null
    }
}

export async function fetchPage(url: string, headers: Record<string, string>): Promise<string> {
    for (let attempt = 0; attempt < 2; attempt++) {
        const viaCurl = await fetchWithCurl(url, headers)
        if (viaCurl) {
            if (viaCurl.status === 429 && attempt === 0) {
                await sleep(1500)
                continue
            }
            if (viaCurl.status === 429 || viaCurl.status === 403 || viaCurl.status === 503) {
                throw new JavmenuBlockedError(`JAVMENU 返回 ${viaCurl.status}`)
            }
            if (viaCurl.status >= 500) throw new Error(`JAVMENU 返回 ${viaCurl.status}`)
            return viaCurl.html
        }
        try {
            return ((await $fetch(url, { headers })) as string) || ''
        } catch (err) {
            const status = Number((err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode ?? 0)
            if (status === 429) {
                if (attempt === 0) {
                    await sleep(1500)
                    continue
                }
                throw new JavmenuBlockedError('JAVMENU 返回 429，请求过于频繁')
            }
            if (status === 403 || status === 503) throw new JavmenuBlockedError(`JAVMENU 返回 ${status}`)
            return ''
        }
    }
    return ''
}

export const isChallengePage = (html: string): boolean => html.includes('Just a moment') || html.includes('cf-challenge')
