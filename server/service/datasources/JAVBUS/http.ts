/**
 * JAVBUS 抓取通道：带 Cookie（默认 existmag=all）优先用 curl，
 * 失败再退回内置 $fetch；支持 Cloudflare 验证页识别。
 */
import { $fetch } from 'ofetch'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { globalState } from '../../../libs/globalState.ts'

const execFileAsync = promisify(execFile)
const MAX_BUFFER = 12 * 1024 * 1024
const STATUS_MARKER = '\n__JAVBUS_HTTP_STATUS__:'

export class JavbusBlockedError extends Error {
    constructor(message = 'JAVBUS 返回了 Cloudflare 验证页') {
        super(message)
        this.name = 'JavbusBlockedError'
    }
}

export class JavbusHttpError extends Error {
    status: number
    constructor(status: number, message: string) {
        super(message)
        this.name = 'JavbusHttpError'
        this.status = status
    }
}

/** 合并用户 Cookie 与默认的 existmag=all（用户自己写了 existmag 就不重复追加） */
export function withJavbusCookie(headers: Record<string, string>): Record<string, string> {
    const setting = String(globalState.scrapeSettings?.javbusCookie || '')
        .trim()
        .replace(/[\r\n]+/g, ' ')
    const existingKey = Object.keys(headers).find((key) => key.toLowerCase() === 'cookie')
    const existing = existingKey ? String(headers[existingKey] || '').trim() : ''
    const base = existing || setting
    if (/existmag=/i.test(base)) return { ...headers, cookie: base }
    return { ...headers, cookie: base ? `${base}; existmag=all` : 'existmag=all' }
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
        console.warn(`[JAVBUS] curl 抓取失败，改用内置请求：${message.slice(0, 120)}`)
        return null
    }
}

export async function fetchPage(url: string, headers: Record<string, string>): Promise<string> {
    const merged = withJavbusCookie(headers)
    const viaCurl = await fetchWithCurl(url, merged)
    if (viaCurl) {
        if (viaCurl.status === 404) throw new JavbusHttpError(404, '沒有您要的結果')
        if (viaCurl.status === 403 || viaCurl.status === 429 || viaCurl.status === 503) {
            throw new JavbusBlockedError(`JAVBUS 返回 ${viaCurl.status}，可能被 Cloudflare 拦截`)
        }
        if (viaCurl.status >= 500) throw new JavbusHttpError(viaCurl.status, `JAVBUS 返回 ${viaCurl.status}`)
        return viaCurl.html
    }
    try {
        const html = (await $fetch(url, { headers: merged })) as string
        return html || ''
    } catch (err) {
        const status = Number((err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode ?? 0)
        if (status === 404) throw new JavbusHttpError(404, '沒有您要的結果')
        if (status === 403 || status === 429 || status === 503) throw new JavbusBlockedError(`JAVBUS 返回 ${status}，可能被 Cloudflare 拦截`)
        console.warn(`[JAVBUS] 内置请求失败：${err instanceof Error ? err.message.slice(0, 100) : err}`)
        return ''
    }
}

/** 判断拿回来的是不是 Cloudflare 挑战页 */
export const isChallengePage = (html: string): boolean => html.includes('Just a moment') || html.includes('cf-challenge')
