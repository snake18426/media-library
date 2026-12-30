/** canvas 原生模块封装：通过 createRequire 避免 Nitro 构建期解析 .node。 */
import { createRequire } from 'module'
import { existsSync } from 'fs'
import { join } from 'path'
import type { Canvas, Image } from 'canvas'

/*
 * 原生模块的解析基准：
 * - 生产镜像只保留 .output，依赖实体化在 .output/server/node_modules；
 * - 开发环境只能用项目根目录。
 *
 * 注意：这里必须严格二选一，不能「两个候选都试试」。
 * canvas.node 一旦被加载两份（根目录一份、.output 一份），
 * pango / cairo 会把同一批 GType 注册两次，进程直接崩：
 * GLib-GObject-CRITICAL: cannot register existing type 'PangoCairoWin32FontMap'。
 */
const DEPENDENCY_ROOTS =
    process.env.NODE_ENV === 'production' ? [join(process.cwd(), '.output', 'server'), process.cwd()] : [process.cwd(), join(process.cwd(), '.output', 'server')]
const base = DEPENDENCY_ROOTS.find((root) => existsSync(join(root, 'node_modules', 'canvas'))) || process.cwd()

// 不使用 import.meta.url：Nitro 构建后会把它改写为 file:///_entry.js
const require = createRequire(join(base, 'noop.js'))
const canvas = require('canvas') as typeof import('canvas')

export const loadImage: typeof import('canvas').loadImage = canvas.loadImage
export const createCanvas: typeof import('canvas').createCanvas = canvas.createCanvas

/** Bun.Image 能把 WebP 转成 JPEG；Node 下没有它 */
interface BunImageCtor {
    new (data: Uint8Array): {
        jpeg: (options?: { quality?: number }) => { toBuffer: () => Promise<Uint8Array> }
    }
}
const bunImage = (globalThis as unknown as { Bun?: { Image?: BunImageCtor } }).Bun?.Image

/**
 * 解码图片：node-canvas 不认 WebP，而数据源常把 WebP 直接存成 fanart.jpg。
 * 先试 canvas，失败就用 Bun.Image 转一层 JPEG 再解；两条都不行才抛错。
 * 裁剪、缩略图这类必须拿到像素的地方统一走它。
 */
export async function loadImageAuto(buffer: Buffer): Promise<Image> {
    try {
        return await loadImage(buffer)
    } catch (err) {
        if (bunImage) {
            try {
                const jpeg = await new bunImage(buffer).jpeg({ quality: 95 }).toBuffer()
                return await loadImage(Buffer.from(jpeg))
            } catch {
                // 落到下面统一抛原始错误
            }
        }
        throw err
    }
}

export type { Canvas, Image }
