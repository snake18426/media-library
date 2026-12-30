/** 登录图形验证码：内存存储 + 5 分钟过期，重启即失效（不需要落库）。 */
import { randomUUID } from 'crypto'
import svgCaptcha from 'svg-captcha'

interface CaptchaEntry {
    text: string
    expires: number
}

const TTL = 5 * 60 * 1000
const store = new Map<string, CaptchaEntry>()

const cleanup = (): void => {
    const now = Date.now()
    for (const [id, entry] of store) {
        if (entry.expires <= now) store.delete(id)
    }
}

export interface CaptchaPayload {
    id: string
    svg: string
}

export const createCaptcha = (): CaptchaPayload => {
    cleanup()
    const captcha = svgCaptcha.create({
        size: 4,
        noise: 2,
        color: true,
        background: '#f3f5f1',
        // 去掉容易混淆的字符，手输体验更稳
        ignoreChars: '0o1ilI'
    })
    const id = randomUUID()
    store.set(id, { text: captcha.text.toLowerCase(), expires: Date.now() + TTL })
    return { id, svg: captcha.data }
}

/** 仅供单测读取答案，业务代码不要用 */
export const peekCaptchaText = (id: string): string | null => store.get(id)?.text ?? null

/** 校验后立即作废：一张图只能用一次 */
export const verifyCaptcha = (id: unknown, text: unknown): boolean => {
    if (typeof id !== 'string' || typeof text !== 'string') return false
    const entry = store.get(id)
    if (!entry) return false
    store.delete(id)
    if (entry.expires <= Date.now()) return false
    return entry.text === text.trim().toLowerCase()
}
