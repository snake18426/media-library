/** 图片裁剪保存：按指定区域绘制到 canvas 并输出 JPEG。 */
import { writeFile } from 'fs/promises'
import { createCanvas } from './canvas.ts'
import type { Image } from './canvas.ts'

/**
 * 保存图片到文件
 * @param {Image} img - 图片
 * @param {number} startX - 起始X坐标
 * @param {number} startY - 起始Y坐标
 * @param {number} destWidth - 目标宽度
 * @param {number} destHeight - 目标高度
 * @param {string} outputPath - 输出路径
 * @returns {Promise<void>}
 */
export async function saveImageToFile(img: Image, startX: number, startY: number, destWidth: number, destHeight: number, outputPath: string): Promise<void> {
    // 创建 Canvas 并绘制
    const canvas = createCanvas(destWidth, destHeight)
    const ctx = canvas.getContext('2d')

    // 绘制裁剪后的图像
    ctx.drawImage(
        img,
        startX,
        startY, // 截取起点
        destWidth,
        destHeight, // 截取尺寸
        0,
        0, // 绘制起点
        destWidth,
        destHeight // 绘制尺寸
    )

    // 保存图像
    const buffer = canvas.toBuffer('image/jpeg')
    await writeFile(outputPath, buffer)
}
