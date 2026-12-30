/** 认证工具：scrypt 哈希、签名 cookie 会话、旧数据迁移与改密。 */
import crypto from 'node:crypto'
import fs from 'fs'
import path from 'path'
import { dataDir } from '../db/index.ts'

const authFilePath = () => path.join(dataDir, 'auth.json')
const cookieName = 'media_library_session'

type RequestEvent = Parameters<typeof parseCookies>[0]
/**
 * 写 cookie 的函数对事件类型更严格。
 *
 * Nitro v3 下处理器收到的是 h3 v2 的 `HTTPEvent`，而兼容层里的 `setCookie` / `deleteCookie`
 * 仍按 h3 v1 的 `H3Event` 声明（运行时靠 nitroLegacy 兜住）。这里只在调用点做一次收窄，
 * 别把整条链路的类型都放宽。等 Nitro v3 正式版对齐后可以去掉。
 */
type CookieEvent = Parameters<typeof setCookie>[0]

interface AuthData {
    /** scrypt 哈希，格式 salt:hash */
    passwordHash?: string
    /** 首次登录是否必须先改密 */
    mustChangePassword?: boolean
    /** 最后一次修改时间（ISO 字符串） */
    updatedAt?: string
    /** 会话签名密钥，首次启动生成 */
    sessionSecret?: string
    /** 登录账号，缺省为 admin */
    username?: string
}

const ensureDataDir = (): void => {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true })
}

function readAuthData(): AuthData | null {
    ensureDataDir()
    const filePath = authFilePath()
    if (!fs.existsSync(filePath)) return null
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8')) as AuthData
    } catch {
        return null
    }
}

function writeAuthData(data: AuthData): void {
    ensureDataDir()
    const filePath = authFilePath()
    const tempPath = `${filePath}.tmp`
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8')
    fs.chmodSync(tempPath, 0o600)
    fs.renameSync(tempPath, filePath)
}

export const DEFAULT_INITIAL_PASSWORD = 'admin123'

/** 首次启动时写入默认密码，强制首次登录后修改 */
export function initAuth() {
    const data = readAuthData()
    if (data?.passwordHash) return
    setPassword(DEFAULT_INITIAL_PASSWORD, true)
    console.warn(`[认证] 已生成默认密码：${DEFAULT_INITIAL_PASSWORD}，请首次登录后立即修改！`)
}

/**
 * 是否需要强制修改密码。
 * 开发环境直接跳过：本地调试会反复清 data/，没必要每次走一遍 /setup。
 * 生产环境仍严格遵循 auth.json 中的 mustChangePassword。
 */
export const needPasswordChange = (): boolean => {
    if (import.meta.dev) return false
    return readAuthData()?.mustChangePassword === true
}

/** 生成 scrypt 哈希：salt:hash */
export function hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex')
    const hash = crypto.scryptSync(String(password), salt, 64).toString('hex')
    return `${salt}:${hash}`
}

export function verifyPassword(password: string, storedValue: string): boolean {
    try {
        const [salt, hash] = String(storedValue).split(':')
        if (!salt || !hash) return false
        const computedValue = crypto.scryptSync(String(password), salt, 64)
        const expectedValue = Buffer.from(hash, 'hex')
        return computedValue.length === expectedValue.length && crypto.timingSafeEqual(computedValue, expectedValue)
    } catch {
        return false
    }
}

/** 首次设置或重置密码 */
export function setPassword(password: string, mustChangePassword = false): void {
    if (!password || String(password).length < 6) throw new Error('密码至少 6 位')
    const data: AuthData = readAuthData() || {}
    data.passwordHash = hashPassword(password)
    data.mustChangePassword = mustChangePassword
    data.updatedAt = new Date().toISOString()
    if (!data.sessionSecret) data.sessionSecret = crypto.randomBytes(32).toString('hex')
    writeAuthData(data)
}

export function changePassword(oldPassword: string, newPassword: string): boolean {
    const data = readAuthData()
    if (!data || !verifyPassword(oldPassword, data.passwordHash || '')) return false
    setPassword(newPassword, false)
    return true
}

/** 校验账号密码，返回是否成功 */
export function validateLogin(username: string, password: string): boolean {
    const data = readAuthData()
    if (!data) return false
    const configuredUsername = data.username || 'admin'
    const usernameMatch = String(username || '').trim() === configuredUsername
    return usernameMatch && verifyPassword(password, data.passwordHash || '')
}

export const getUsername = () => readAuthData()?.username || 'admin'

function getSessionSecret() {
    const data = readAuthData()
    return data?.sessionSecret || ''
}

/** 生成签名 session：payload.signature */
export function createSession(username: string): string {
    const payload = Buffer.from(
        JSON.stringify({
            u: username,
            exp: Date.now() + 7 * 24 * 60 * 60 * 1000
        })
    ).toString('base64url')
    const signature = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url')
    return `${payload}.${signature}`
}

export function verifySession(token: string): boolean {
    if (!token || typeof token !== 'string') return false
    const [payload, signature] = token.split('.')
    if (!payload || !signature) return false
    const expectedSignature = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url')
    const a = Buffer.from(signature)
    const b = Buffer.from(expectedSignature)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false
    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
        return data.exp > Date.now()
    } catch {
        return false
    }
}

export const getCookieName = () => cookieName

export function getSessionFromRequest(event: RequestEvent): boolean {
    const cookie = parseCookies(event)[cookieName]
    return verifySession(cookie)
}

export function setSessionCookie(event: RequestEvent, token: string): void {
    setCookie(event as unknown as CookieEvent, cookieName, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: false,
        path: '/',
        maxAge: 7 * 24 * 60 * 60
    })
}

export function clearSessionCookie(event: RequestEvent): void {
    deleteCookie(event as unknown as CookieEvent, cookieName, { path: '/' })
}
