/**
 * 取帧画面的几何计算：旋转 + 等比放进 16:9 画布。
 *
 * 背景图是横版用的，竖屏帧（或用户转了 90° 的画面）直接铺满会被拉成一团，
 * 所以统一「等比缩放到画布内 + 两侧补黑边」，比例永远不变形。
 */

export interface FrameBox {
    /** 缩放比例（原图像素 → 画布像素） */
    scale: number
    /** 旋转后画面在画布上的宽 */
    width: number
    /** 旋转后画面在画布上的高 */
    height: number
}

/**
 * 算出画面在画布里的尺寸。
 * @param rotation 顺时针角度，0 / 90 / 180 / 270
 * @param sourceWidth 原图宽
 * @param sourceHeight 原图高
 * @param canvasWidth 画布宽（默认 1600）
 * @param canvasHeight 画布高（默认 900）
 */
export function fitFrame(rotation: number, sourceWidth: number, sourceHeight: number, canvasWidth = 1600, canvasHeight = 900): FrameBox {
    const swap = Math.abs(rotation % 180) === 90
    // 转过 90° 后视觉宽高互换
    const boxWidth = swap ? sourceHeight : sourceWidth
    const boxHeight = swap ? sourceWidth : sourceHeight
    if (!boxWidth || !boxHeight) return { scale: 1, width: 0, height: 0 }
    // 只缩不放：小图放大到画布会糊，交给浏览器 contain 显示
    const scale = Math.min(canvasWidth / boxWidth, canvasHeight / boxHeight, 1)
    return { scale, width: Math.round(boxWidth * scale), height: Math.round(boxHeight * scale) }
}

/** 画面居中后左右各留多宽（补黑边用） */
export const sideBarWidth = (canvasWidth: number, box: FrameBox): number => Math.max(0, Math.round((canvasWidth - box.width) / 2))
