/** JavRate 请求层：Cookie 合并与被拦截识别（不发真实请求）。 */
import { describe, expect, it } from 'bun:test'
import { globalState } from '../server/libs/globalState.ts'
import { isChallengePage, JavrateBlockedError, withJavrateCookie } from '../server/service/datasources/JAVRATE/http.ts'

describe('withJavrateCookie', () => {
    it('没填 Cookie 时不加头，行为和以前一致', () => {
        globalState.scrapeSettings.javrateCookie = ''
        const headers = { 'user-agent': 'UA' }
        expect(withJavrateCookie(headers)).toEqual({ 'user-agent': 'UA' })
    })

    it('填了 Cookie 就并进请求头', () => {
        globalState.scrapeSettings.javrateCookie = 'cf_clearance=abc; session=xyz'
        const headers = withJavrateCookie({ 'user-agent': 'UA' })
        expect(headers.cookie).toBe('cf_clearance=abc; session=xyz')
        expect(headers['user-agent']).toBe('UA')
    })

    it('调用方自己给了 cookie 时不覆盖', () => {
        globalState.scrapeSettings.javrateCookie = 'from-settings'
        expect(withJavrateCookie({ cookie: 'explicit' }).cookie).toBe('explicit')
        globalState.scrapeSettings.javrateCookie = ''
    })

    it('首尾空白会被去掉，只剩空白等于没填', () => {
        globalState.scrapeSettings.javrateCookie = '   '
        expect(withJavrateCookie({}).cookie).toBeUndefined()
        globalState.scrapeSettings.javrateCookie = '  cf_clearance=abc  '
        expect(withJavrateCookie({}).cookie).toBe('cf_clearance=abc')
        globalState.scrapeSettings.javrateCookie = ''
    })
})

describe('被拦截的识别', () => {
    it('Cloudflare 挑战页能被认出来', () => {
        expect(isChallengePage('<html><title>Just a moment...</title></html>')).toBe(true)
        expect(isChallengePage('<div id="cf-challenge"></div>')).toBe(true)
        expect(isChallengePage('<html><body>正常页面</body></html>')).toBe(false)
    })

    it('错误类型带自己的名字，接口据此回「去填 Cookie」', () => {
        const err = new JavrateBlockedError()
        expect(err).toBeInstanceOf(Error)
        expect(err.name).toBe('JavrateBlockedError')
    })
})
