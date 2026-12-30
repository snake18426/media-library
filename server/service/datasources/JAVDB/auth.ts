/**
 * JAVDB 账号密码登录（带图形验证码）。
 *
 * 站点登录表单强制要求 _rucaptcha，没法后台直接拿账号密码换 Cookie；
 * 这里把登录页 + 验证码图片取回来给前端输入，再把登录成功后的 Cookie 交给设置页保存。
 * 临时 Cookie jar 放在系统临时目录，用完即删；密码不落盘、不写日志。
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { globalState } from '../../../libs/globalState.ts'
import { normalizeJavdbSite } from './http.ts'

const execFileAsync = promisify(execFile)
const MAX_BUFFER = 12 * 1024 * 1024
const LOGIN_TTL_MS = 5 * 60 * 1000

interface PendingLogin {
    dir: string
    jar: string
    csrfToken: string
    siteUrl: string
    expiresAt: number
}

const pending = new Map<string, PendingLogin>()

const userAgent = (): string =>
    globalState.scrapeSettings?.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

async function runCurl(args: string[]): Promise<string> {
    const { stdout } = await execFileAsync('curl', args, { maxBuffer: MAX_BUFFER, timeout: 35_000, windowsHide: true })
    return String(stdout || '')
}

async function removePending(id: string): Promise<void> {
    const state = pending.get(id)
    if (!state) return
    pending.delete(id)
    await rm(state.dir, { recursive: true, force: true }).catch(() => undefined)
}

async function cleanupExpired(): Promise<void> {
    const now = Date.now()
    for (const [id, state] of pending) {
        if (state.expiresAt <= now) await removePending(id)
    }
}

const imageMime = (buffer: Buffer): string => {
    if (buffer[0] === 0x89 && buffer[1] === 0x50) return 'image/png'
    if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg'
    return 'image/gif'
}

export interface JavdbCaptchaResult {
    id: string
    /** data:image/...;base64 形式，前端直接放 img src */
    image: string
}

/** 获取登录验证码：保存一份临时 cookie jar + csrf token，等待用户提交账号密码与验证码 */
export async function createJavdbCaptcha(): Promise<JavdbCaptchaResult> {
    await cleanupExpired()
    const siteUrl = normalizeJavdbSite(globalState.scrapeSettings?.JAVDB || 'https://javdb.com')
    const loginUrl = `${siteUrl}/login`
    const dir = await mkdtemp(path.join(tmpdir(), 'javdb-login-'))
    const jar = path.join(dir, 'cookies.txt')
    const captchaFile = path.join(dir, 'captcha.img')
    try {
        const html = await runCurl([
            '-sS',
            '-L',
            '--compressed',
            '--max-time',
            '30',
            '-A',
            userAgent(),
            '-c',
            jar,
            '-b',
            jar,
            '-H',
            'accept-language: zh-CN,zh;q=0.9',
            loginUrl
        ])
        const csrfToken = /<meta name="csrf-token" content="([^"]+)"/i.exec(html)?.[1] || ''
        if (!csrfToken) throw new Error('JAVDB 登录页解析失败（可能被 Cloudflare 拦截）')
        const captchaPath = /data-auth-captcha-url-value="([^"]+)"/i.exec(html)?.[1] || '/rucaptcha/'
        const captchaUrl = new URL(captchaPath, `${siteUrl}/`).toString()
        await runCurl([
            '-sS',
            '--max-time',
            '30',
            '-A',
            userAgent(),
            '-b',
            jar,
            '-c',
            jar,
            '-H',
            `Referer: ${loginUrl}`,
            '-H',
            'Accept: image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
            '-o',
            captchaFile,
            captchaUrl
        ])
        const image = await readFile(captchaFile)
        if (!image.length) throw new Error('JAVDB 验证码为空')

        const id = randomUUID()
        pending.set(id, { dir, jar, csrfToken, siteUrl, expiresAt: Date.now() + LOGIN_TTL_MS })
        return { id, image: `data:${imageMime(image)};base64,${image.toString('base64')}` }
    } catch (err) {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined)
        throw err
    }
}

/** 读取 curl 保存的 Netscape cookie jar，拼成请求头用的 Cookie 字符串 */
export function cookieHeaderFromJar(content: string): string {
    const cookies: string[] = []
    for (const rawLine of content.split(/\r?\n/)) {
        if (!rawLine.trim()) continue
        const line = rawLine.startsWith('#HttpOnly_') ? rawLine.slice('#HttpOnly_'.length) : rawLine
        if (line.startsWith('#')) continue
        const parts = line.split('\t')
        if (parts.length < 7) continue
        const name = parts[5]?.trim()
        const value = parts[6]?.trim()
        if (!name) continue
        cookies.push(`${name}=${value || ''}`)
    }
    return cookies.join('; ')
}

export interface JavdbLoginResult {
    ok: boolean
    cookie?: string
    error?: string
}

/** 提交账号密码 + 图形验证码；成功后返回可直接填进设置里的 Cookie 串 */
export async function submitJavdbLogin(id: string, username: string, password: string, captcha: string): Promise<JavdbLoginResult> {
    await cleanupExpired()
    const state = pending.get(id)
    if (!state) return { ok: false, error: '验证码已过期，请重新获取' }
    try {
        const { siteUrl, jar } = state
        const loginUrl = `${siteUrl}/login`
        const output = await runCurl([
            '-sS',
            '--compressed',
            '--max-time',
            '30',
            '-A',
            userAgent(),
            '-b',
            jar,
            '-c',
            jar,
            '-H',
            `X-CSRF-Token: ${state.csrfToken}`,
            '-H',
            'X-Requested-With: XMLHttpRequest',
            '-H',
            'Accept: application/json',
            '-H',
            `Referer: ${loginUrl}`,
            '-H',
            `Origin: ${siteUrl}`,
            '--data-urlencode',
            'page=1',
            '--data-urlencode',
            `email=${username}`,
            '--data-urlencode',
            `password=${password}`,
            '--data-urlencode',
            `_rucaptcha=${captcha}`,
            '--data-urlencode',
            'remember=1',
            `${siteUrl}/auth/signin`
        ])
        let payload: { ok?: boolean; errors?: Record<string, string> } | null = null
        try {
            payload = JSON.parse(output) as { ok?: boolean; errors?: Record<string, string> }
        } catch {
            payload = null
        }
        if (!payload) return { ok: false, error: 'JAVDB 登录返回异常，请稍后重试' }
        if (payload.ok) {
            const jarText = await readFile(jar, 'utf8')
            const cookie = cookieHeaderFromJar(jarText)
            if (!cookie) return { ok: false, error: 'JAVDB 登录成功但未拿到会话 Cookie' }
            return { ok: true, cookie }
        }
        const errors = payload.errors || {}
        const message = errors.captcha || errors.base || errors.email || errors.password || Object.values(errors)[0] || 'JAVDB 登录失败'
        return { ok: false, error: message }
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'JAVDB 登录失败' }
    } finally {
        await removePending(id)
    }
}
