/** 登录验证码：一次一换、过期作废、大小写不敏感。 */
import { describe, expect, it } from 'bun:test'
import { createCaptcha, peekCaptchaText, verifyCaptcha } from '../server/service/captcha.ts'

describe('图形验证码', () => {
    it('生成后能按 id 取回答案，且校验不区分大小写', () => {
        const { id, svg } = createCaptcha()
        expect(svg).toContain('<svg')
        const text = peekCaptchaText(id)
        expect(text).toBeTruthy()
        expect(verifyCaptcha(id, text!.toUpperCase())).toBe(true)
    })

    it('用过一次就作废，重复用同一个 id 会失败', () => {
        const { id } = createCaptcha()
        const text = peekCaptchaText(id)!
        expect(verifyCaptcha(id, text)).toBe(true)
        expect(verifyCaptcha(id, text)).toBe(false)
    })

    it('错误答案 / 未知 id / 非字符串都拒绝', () => {
        const { id } = createCaptcha()
        expect(verifyCaptcha(id, 'zzzz')).toBe(false)
        expect(verifyCaptcha('nope', 'abcd')).toBe(false)
        expect(verifyCaptcha(undefined, 'abcd')).toBe(false)
    })
})
