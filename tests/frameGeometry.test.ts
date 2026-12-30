/** 取帧几何：旋转后等比放进 16:9 画布，竖屏与 4:3 都要靠两侧黑边补齐。 */
import { describe, expect, it } from 'bun:test'
import { fitFrame, sideBarWidth } from '../app/composables/frameGeometry.ts'

describe('fitFrame', () => {
    it('16:9 原片铺满画布，没有黑边', () => {
        const box = fitFrame(0, 1920, 1080)
        expect(box.width).toBe(1600)
        expect(box.height).toBe(900)
        expect(sideBarWidth(1600, box)).toBe(0)
    })

    it('竖屏 1080x1920 等比缩进画布，左右各留 350 黑边', () => {
        const box = fitFrame(0, 1080, 1920)
        expect(box.height).toBe(900)
        expect(box.width).toBe(506)
        // (1600 - 506) / 2 = 547：横屏画布里放竖屏，两侧黑边是对称的
        expect(sideBarWidth(1600, box)).toBe(547)
        expect(box.width + sideBarWidth(1600, box) * 2).toBe(1600)
    })

    it('4:3 画面居中，两侧各 200', () => {
        const box = fitFrame(0, 1440, 1080)
        expect(box.width).toBe(1200)
        expect(box.height).toBe(900)
        expect(sideBarWidth(1600, box)).toBe(200)
    })

    it('横屏片转 90° 变成竖屏，走同一套黑边规则', () => {
        const box = fitFrame(90, 1920, 1080)
        expect(box.height).toBe(900)
        expect(box.width).toBe(506)
        expect(sideBarWidth(1600, box)).toBe(547)
    })

    it('竖屏片转 90° 正好铺满', () => {
        const box = fitFrame(90, 1080, 1920)
        expect(box.width).toBe(1600)
        expect(box.height).toBe(900)
        expect(sideBarWidth(1600, box)).toBe(0)
    })

    it('小图不放大：只缩不放，避免糊', () => {
        const box = fitFrame(0, 640, 360)
        expect(box.width).toBe(640)
        expect(box.height).toBe(360)
    })

    it('尺寸未知时不崩', () => {
        expect(fitFrame(0, 0, 0).width).toBe(0)
        expect(fitFrame(180, 1920, 1080).width).toBe(1600)
    })
})
