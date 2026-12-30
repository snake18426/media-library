/**
 * JAVDB 的抓取通道。
 *
 * 和 JavRate 一样在 Cloudflare 后面：优先用系统 curl（同 UA 能拿到页面），
 * 失败再退回内置 $fetch；支持在系统设置里填写浏览器 Cookie（含登录态）。
 */
import { $fetch } from 'ofetch'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { globalState } from '../../../libs/globalState.ts'

const execFileAsync = promisify(execFile)

/** 被 Cloudflare 验证页挡住 */
export class JavdbBlockedError extends Error {
    constructor(message = 'JAVDB 返回了 Cloudflare 验证页') {
        super(message)
        this.name = 'JavdbBlockedError'
    }
}

/** 页面要求登录，但设置里没有可用 Cookie */
export class JavdbLoginError extends Error {
    constructor(message = 'JAVDB 需要登录，请在系统设置填写 JAVDB Cookie') {
        super(message)
        this.name = 'JavdbLoginError'
    }
}

/** 规范化站点根地址：www.javdb.com 会 301 到 javdb.com，统一成后者减少一次跳转 */
export const normalizeJavdbSite = (siteUrl: string): string =>
    (siteUrl || 'https://javdb.com')
        .trim()
        .replace(/\/+$/, '')
        .replace(/^https?:\/\/www\.javdb\.com/i, 'https://javdb.com')

/** 把设置里的 Cookie 并进请求头（首尾空白清理，Cookie 里的换行压成空格） */
export function withJavdbCookie(headers: Record<string, string>): Record<string, string> {
    const cookie = String(globalState.scrapeSettings?.javdbCookie || '')
        .trim()
        .replace(/[\r\n]+/g, ' ')
    if (!cookie) return headers
    if (Object.keys(headers).some((key) => key.toLowerCase() === 'cookie')) return headers
    return { ...headers, cookie }
}

const MAX_BUFFER = 12 * 1024 * 1024

async function fetchWithCurl(url: string, headers: Record<string, string>): Promise<string | null> {
    const args = ['-sS', '-L', '--compressed', '--max-time', '30']
    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() === 'user-agent') args.push('-A', value)
        else args.push('-H', `${key}: ${value}`)
    }
    args.push(url)
    try {
        const { stdout } = await execFileAsync('curl', args, { maxBuffer: MAX_BUFFER, timeout: 35_000, windowsHide: true })
        return stdout
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        console.warn(`[JAVDB] curl 抓取失败，改用内置请求：${message.slice(0, 120)}`)
        return null
    }
}

export async function fetchPage(url: string, headers: Record<string, string>): Promise<string> {
    const merged = withJavdbCookie(headers)
    const viaCurl = await fetchWithCurl(url, merged)
    if (viaCurl && viaCurl.length > 0) return viaCurl

    try {
        const html = (await $fetch(url, { headers: merged })) as string
        return html || ''
    } catch (err) {
        const status = Number((err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode ?? 0)
        if (status === 401) throw new JavdbLoginError()
        if (status === 403 || status === 429 || status === 503) throw new JavdbBlockedError(`JAVDB 返回 ${status}，可能被 Cloudflare 拦截`)
        console.warn(`[JAVDB] 内置请求失败：${err instanceof Error ? err.message.slice(0, 100) : err}`)
        return ''
    }
}

/** 判断拿回来的是不是 Cloudflare 挑战页 */
export const isChallengePage = (html: string): boolean => html.includes('Just a moment') || html.includes('cf-challenge')

/**
 * 判断页面是不是真正的登录页。
 * 注意：普通页面也会内嵌一个隐藏的登录弹窗（data-auth-view="signin"），
 * 必须看 data-auth-page-value="true" 或登录页标题，不能只看表单是否存在。
 */
export const isLoginPage = (html: string): boolean =>
    /data-auth-page-value="true"/i.test(html) ||
    /<title>[^<]*登入[^<]*JavDB/i.test(html) ||
    /"login_required"\s*:\s*true/i.test(html)
