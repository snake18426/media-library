/**
 * JAVLIBRARY 抓取通道。
 *
 * 站点在 Cloudflare 后面，机房 IP 常被 403「Just a moment」拦截；
 * 优先用系统 curl（可携带设置里的 Cookie：cf_clearance 等），失败再退回 $fetch。
 */
import { $fetch } from 'ofetch'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { globalState } from '../../../libs/globalState.ts'

const execFileAsync = promisify(execFile)
const MAX_BUFFER = 12 * 1024 * 1024
const STATUS_MARKER = '\n__JAVLIB_HTTP_STATUS__:'

export class JavlibBlockedError extends Error {
    constructor(message = 'JAVLIBRARY 被 Cloudflare 拦截，请在系统设置填写 JAVLIBRARY Cookie') {
        super(message)
        this.name = 'JavlibBlockedError'
    }
}

/** 站点根地址规范：没写语言路径时默认走简体中文 /cn */
export const normalizeJavlibSite = (siteUrl: string): string => {
    const trimmed = (siteUrl || 'https://www.javlibrary.com/cn').trim().replace(/\/+$/, '')
    try {
        const url = new URL(trimmed)
        if (!url.pathname || url.pathname === '/') return `${url.origin}/cn`
        return trimmed
    } catch {
        return trimmed
    }
}

/** 把设置里的 JAVLIBRARY Cookie 并进请求头 */
export function withJavlibraryCookie(headers: Record<string, string>): Record<string, string> {
    const cookie = String(globalState.scrapeSettings?.javlibraryCookie || '')
        .trim()
        .replace(/[\r\n]+/g, ' ')
    if (!cookie) return headers
    if (Object.keys(headers).some((key) => key.toLowerCase() === 'cookie')) return headers
    return { ...headers, cookie }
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
        const message = err instanceof Error ? err.message : String(err)
        console.warn(`[JAVLIBRARY] curl 抓取失败，改用内置请求：${message.slice(0, 120)}`)
        return null
    }
}

export async function fetchPage(url: string, headers: Record<string, string>): Promise<string> {
    const merged = withJavlibraryCookie(headers)
    const viaCurl = await fetchWithCurl(url, merged)
    if (viaCurl) {
        if (viaCurl.status === 403 || viaCurl.status === 429 || viaCurl.status === 503) {
            throw new JavlibBlockedError(`JAVLIBRARY 返回 ${viaCurl.status}，可能被 Cloudflare 拦截`)
        }
        if (viaCurl.status >= 500) throw new Error(`JAVLIBRARY 返回 ${viaCurl.status}`)
        return viaCurl.html
    }
    try {
        const html = (await $fetch(url, { headers: merged })) as string
        return html || ''
    } catch (err) {
        const status = Number((err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode ?? 0)
        if (status === 403 || status === 429 || status === 503) throw new JavlibBlockedError(`JAVLIBRARY 返回 ${status}，可能被 Cloudflare 拦截`)
        console.warn(`[JAVLIBRARY] 内置请求失败：${err instanceof Error ? err.message.slice(0, 100) : err}`)
        return ''
    }
}

export const isChallengePage = (html: string): boolean =>
    html.includes('Just a moment') || html.includes('cf-challenge') || /<title>\s*Just a moment/i.test(html)
