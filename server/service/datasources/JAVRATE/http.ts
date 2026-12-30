/**
 * JAVRATE 的抓取通道。
 *
 * 站点在 Cloudflare 后面，用 Node 的 TLS 指纹请求（fetch / axios 都一样）会被判成
 * 机器人返回 403「Just a moment...」；同 UA 的 curl 却能正常拿到 HTML。
 * 所以优先用系统 curl，失败（没装 curl / 被沙箱禁掉子进程）再退回 $fetch 并给出原因。
 */
import { $fetch } from 'ofetch'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { globalState } from '../../../libs/globalState.ts'

const execFileAsync = promisify(execFile)

/**
 * 被 Cloudflare 验证页挡住。
 * 单独一个错误类型，好让接口回答「被拦了，去填 Cookie」而不是「没搜到这个人」。
 */
export class JavrateBlockedError extends Error {
    constructor(message = 'JavRate 返回了 Cloudflare 验证页') {
        super(message)
        this.name = 'JavrateBlockedError'
    }
}

/**
 * 把设置里的 Cookie 并进请求头。
 * 站点在 Cloudflare 后面，机房 IP 常常要先过验证；带上真实浏览器的 cf_clearance 才能稳定拿到 HTML。
 * 空值时不加这个头，行为与以前一致。
 */
export function withJavrateCookie(headers: Record<string, string>): Record<string, string> {
    const cookie = String(globalState.scrapeSettings?.javrateCookie || '').trim()
    if (!cookie) return headers
    if (Object.keys(headers).some((key) => key.toLowerCase() === 'cookie')) return headers
    return { ...headers, cookie }
}

const MAX_BUFFER = 12 * 1024 * 1024

/** curl 可用时用它；拿不到就返回 null，交给调用方退回 $fetch */
async function fetchWithCurl(url: string, headers: Record<string, string>): Promise<string | null> {
    const args = ['-sS', '-L', '--compressed', '--max-time', '30']
    for (const [key, value] of Object.entries(headers)) {
        // 注意：UA 必须用 -A 传。用 -H 'user-agent: ...' 会被 Cloudflare 判成机器人返回 403，
        // 两种写法在这台站点的表现完全不同（-A 200 / -H 403）。
        if (key.toLowerCase() === 'user-agent') args.push('-A', value)
        else args.push('-H', `${key}: ${value}`)
    }
    args.push(url)
    try {
        const { stdout } = await execFileAsync('curl', args, { maxBuffer: MAX_BUFFER, timeout: 35_000, windowsHide: true })
        return stdout
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        console.warn(`[JAVRATE] curl 抓取失败，改用内置请求：${message.slice(0, 120)}`)
        return null
    }
}

export async function fetchPage(url: string, headers: Record<string, string>): Promise<string> {
    // 配置里常写成不带 www 的 javrate.com，实际只有 www 能过 Cloudflare
    const normalized = url.replace(/^https?:\/\/javrate\.com\//i, 'https://www.javrate.com/')
    const merged = withJavrateCookie(headers)

    const viaCurl = await fetchWithCurl(normalized, merged)
    if (viaCurl && viaCurl.length > 0) return viaCurl

    // 兜底：能过就是运气，过不了会是一段 Cloudflare 挑战页（或直接 403），交给调用方判空
    try {
        const html = (await $fetch(normalized, { headers: merged })) as string
        return html || ''
    } catch (err) {
        /*
         * 403 / 429 / 503 基本就是 Cloudflare 拦人（挑战页有时连 body 都不给）。
         * 这里直接抛专用错误，接口才能回答「被拦了，去填 Cookie」而不是「没搜到这个人」。
         */
        const status = Number((err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode ?? 0)
        if (status === 403 || status === 429 || status === 503) throw new JavrateBlockedError(`JavRate 返回 ${status}，可能被 Cloudflare 拦截`)
        console.warn(`[JAVRATE] 内置请求失败：${err instanceof Error ? err.message.slice(0, 100) : err}`)
        return ''
    }
}

/** 判断拿回来的是不是 Cloudflare 挑战页，避免把它当成「没有结果」 */
export const isChallengePage = (html: string): boolean => html.includes('Just a moment') || html.includes('cf-challenge')
