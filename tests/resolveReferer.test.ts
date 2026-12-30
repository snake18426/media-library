/** 图片 Referer 校正单测：跨站 Referer 会被防盗链判 403。 */
import { describe, expect, it } from 'bun:test'
import { resolveReferer } from '../server/libs/downloadImage.ts'

describe('图片 Referer 校正', () => {
    it('跨站 Referer 换成图片自身域名', () => {
        expect(resolveReferer('https://www.javbus.com/imgs/cover/196v_b.jpg', 'https://www.javdb.com/v/6Wbv9')).toBe('https://www.javbus.com/')
    })

    it('同站 Referer 保持原样', () => {
        expect(resolveReferer('https://www.javbus.com/imgs/cover/196v_b.jpg', 'https://www.javbus.com/HEYZO-2205')).toBe('https://www.javbus.com/HEYZO-2205')
    })

    it('子域与主域视为同站（DMM 图床）', () => {
        expect(resolveReferer('https://awsimgsrc.dmm.co.jp/dig_white/digital/video/heyzo00205/heyzo00205ps.jpg', 'https://dmm.co.jp')).toBe('https://dmm.co.jp')
    })

    it('没有 Referer 时用图片域名', () => {
        expect(resolveReferer('https://example.com/a.jpg', '')).toBe('https://example.com/')
    })
})
