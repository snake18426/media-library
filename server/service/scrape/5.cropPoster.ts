/**
 * 刮削步骤 5：生成海报（poster.jpg）。
 * 常规刮削走 cropPoster：优先 DMM 高清封面，其次人脸裁剪；
 * 用户在界面上手动选择时走 cropPosterByMode：固定右半边 / AI 人脸 / 手动选框。
 */
import fs from 'fs/promises'
import { debug } from '../../utils/logger.ts'
import { existsSync } from 'fs'
import { dirname, join, sep } from 'path'
import { createRequire } from 'module'
import { createCanvas, loadImageAuto } from '../../libs/canvas.ts'
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm'
import faceAPI from '@vladmandic/face-api/dist/face-api.node-wasm.js'
import { globalState } from '../../libs/globalState.ts'
import { resolveItemImage } from '../../libs/itemImage.ts'
import { saveImageToFile } from '../../libs/saveImage.ts'
import { downloadImage } from '../../libs/downloadImage.ts'
import { imageName, savedImageName } from '../../libs/movieLayout.ts'
import { upsertItem } from '../../db/items.ts'

// face-api 的类型只暴露了推理 API，这里补齐运行时后端控制方法
const tfRuntime = faceAPI.tf as unknown as {
    setBackend: (name: string) => Promise<boolean>
    ready: () => Promise<void>
}

// 使用 WASM 后端，避免 tfjs-node 原生二进制在不同 Node 版本下缺失
const require = createRequire(join(process.cwd(), 'noop.js'))
const wasmDir = dirname(require.resolve('@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm'))
setWasmPaths(wasmDir + sep)

// 模型目录候选：开发态 server/models，构建产物 public/models
const modelDirCandidates = [join(process.cwd(), 'public/models'), join(process.cwd(), '.output/public/models')]
const resolveModelDir = () => modelDirCandidates.find((dir) => existsSync(join(dir, 'ssd_mobilenetv1_model-weights_manifest.json'))) || modelDirCandidates[0]

// 初始化人脸识别模型
let modelsLoaded = false
let modelInitializing: Promise<void> | undefined

async function initFaceApi(modelPath = resolveModelDir()): Promise<void> {
    if (modelsLoaded) return
    if (modelInitializing) return modelInitializing

    modelInitializing = (async () => {
        await tfRuntime.setBackend('wasm')
        await tfRuntime.ready()

        // 加载所需模型
        await faceAPI.nets.ssdMobilenetv1.loadFromDisk(modelPath)

        modelsLoaded = true
        debug('人脸识别模型加载完成')
    })()

    try {
        await modelInitializing
    } finally {
        modelInitializing = undefined
    }
}

async function tryDownloadHdCover(code: string, posterPath: string): Promise<boolean> {
    const dmmCode = code.split('-').join('00').toLowerCase()
    const downloadUrl = `https://awsimgsrc.dmm.co.jp/dig_white/digital/video/${dmmCode}/${dmmCode}pl.jpg`
    const imageBuffer = await downloadImage(downloadUrl, 'https://dmm.co.jp')
    if (!imageBuffer) {
        return false
    }
    const img = await loadImageAuto(imageBuffer)
    await saveImageToFile(img, 0, 0, img.width, img.height, posterPath)
    debug('下载高清封面图成功！')
    return true
}

/** 前端可选的裁剪方式 */
export type CropMode = 'right' | 'face' | 'manual'

/** 人脸框（相对背景图的 0-1 比例） */
export interface FaceRect {
    x: number
    y: number
    width: number
    height: number
}

/** 手动裁剪选框：相对背景图的 0-1 比例 */
export interface CropBox {
    x: number
    y: number
    width: number
    height: number
}

/** 竖版海报宽高比（宽 / 高） */
const POSTER_RATIO = 0.7029702970297

/**
 * DVD 展开图中缝占整张背景图的比例，用于右半边裁剪时避让。
 * 标准 DVD 包装展开尺寸约 273×183mm，中缝约 14mm，占比 ≈ 5%。
 */
const SPINE_RATIO = 0.05

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max)

/**
 * 封面写好后同步标记。
 * 以前只写文件不改 hasPoster：手动点「生成海报」恢复封面后，列表仍显示「无封面图」，
 * 得等下一次扫描才纠正。
 */
function markPosterReady(movieInfo: MovieListItem): void {
    movieInfo.hasPoster = true
    movieInfo.hasImages = Boolean(movieInfo.hasFanart)
    movieInfo.organized = Boolean(movieInfo.hasImages && movieInfo.hasMetadata)
    upsertItem(movieInfo)
}

/**
 * 按用户指定的方式从背景图裁剪封面。
 * 与 cropPoster 的差别：严格遵从选择 —— 不尝试 DMM 高清封面，也不受「人脸识别裁剪」开关限制。
 * @param movieInfo 影片信息（folder 需指向含 fanart.jpg 的目录）
 * @param mode right = 固定右半边；face = AI 人脸；manual = 使用传入选框
 * @param box 手动裁剪选框（0-1 比例），仅 manual 模式需要
 * @param target layout = 整理流程按当前设置命名；saved = 手动裁剪，按影片自身已落盘布局命名
 */
export async function cropPosterByMode(
    movieInfo: MovieListItem,
    mode: CropMode,
    box?: CropBox,
    faceBox?: FaceRect,
    target: 'layout' | 'saved' = 'layout'
): Promise<void> {
    const fanartPath = resolveItemImage(movieInfo, 'fanart')
    if (!fanartPath) throw new Error('找不到背景图，无法裁剪封面')
    // 手动裁剪按影片自身布局落盘：扁平布局是「视频名-poster.jpg」，不能按当前全局开关算名字
    const existingPoster = target === 'saved' ? resolveItemImage(movieInfo, 'poster') : null
    const posterPath = existingPoster || join(movieInfo.folder, target === 'saved' ? savedImageName(movieInfo, 'poster') : imageName(movieInfo, 'poster'))
    const imageBuffer = await fs.readFile(fanartPath)
    const img = await loadImageAuto(imageBuffer)
    const { width: bgWidth, height: bgHeight } = img

    // 手动裁剪：按前端选框换算像素，比例已由前端约束
    if (mode === 'manual') {
        if (!box) throw new Error('缺少手动裁剪区域')
        const startX = clamp(Math.round(box.x * bgWidth), 0, Math.max(0, bgWidth - 8))
        const startY = clamp(Math.round(box.y * bgHeight), 0, Math.max(0, bgHeight - 8))
        const width = clamp(Math.round(box.width * bgWidth), 8, bgWidth - startX)
        const height = clamp(Math.round(box.height * bgHeight), 8, bgHeight - startY)
        await saveImageToFile(img, startX, startY, width, height, posterPath)
        markPosterReady(movieInfo)
        debug(`手动裁剪封面：${width}x${height} @ ${startX},${startY}`)
        return
    }

    const coverHeight = bgHeight
    const coverWidth = Math.min(Math.round(coverHeight * POSTER_RATIO), bgWidth)

    if (mode === 'right') {
        /*
         * DVD 包装展开图 = 正面 + 中缝 + 背面，中缝正好压在中线上。
         * 直接贴右边缘或从中线裁，都会把中缝的印刷内容带进封面，因此：
         * 起点取「中线 + 半个中缝」，右侧到图边为止（背面外沿本身就在图内）。
         * 可用宽度不足按海报比例时，改为收缩高度，保证封面比例不被拉伸。
         */
        const spine = Math.round(bgWidth * SPINE_RATIO)
        const rightStart = Math.min(Math.round(bgWidth / 2 + spine / 2), bgWidth - 8)
        const availableWidth = bgWidth - rightStart
        const width = Math.max(8, Math.min(coverWidth, availableWidth))
        const height = Math.min(bgHeight, Math.max(8, Math.round(width / POSTER_RATIO)))
        const startY = Math.round((bgHeight - height) / 2)
        await saveImageToFile(img, rightStart, startY, width, height, posterPath)
        markPosterReady(movieInfo)
        debug(`右半边裁剪：${width}x${height} @ ${rightStart},${startY}（中缝 ${spine}px）`)
        return
    }

    // 人脸：优先采用前端选定的人脸，避免重复跑模型
    let centerX = bgWidth / 2
    if (faceBox && faceBox.width > 0) {
        centerX = (faceBox.x + faceBox.width / 2) * bgWidth
    } else {
        if (!faceAPI.nets.ssdMobilenetv1.isLoaded) {
            await initFaceApi()
        }
        const canvas = createCanvas(bgWidth, bgHeight)
        canvas.getContext('2d').drawImage(img, 0, 0)
        const inputTensor = faceAPI.tf.browser.fromPixels(canvas as unknown as HTMLCanvasElement)
        let detection
        try {
            detection = await faceAPI.detectSingleFace(
                inputTensor,
                new faceAPI.SsdMobilenetv1Options({
                    minConfidence: globalState.scrapeSettings.faceConfidence * 0.01,
                    maxResults: 1
                })
            )
        } finally {
            inputTensor.dispose()
        }
        if (detection) {
            centerX = detection.box.x + detection.box.width / 2
        } else {
            console.warn('未检测到人脸，退回居中裁剪')
        }
    }

    const startX = clamp(Math.round(centerX - coverWidth / 2), 0, Math.max(0, bgWidth - coverWidth))
    await saveImageToFile(img, startX, 0, coverWidth, coverHeight, posterPath)
    markPosterReady(movieInfo)
    debug(`按 ${mode} 方式裁剪封面：${coverWidth}x${coverHeight} @ ${startX},0`)
}

/**
 * 下载的封面太小时用的兜底：直接拿背景图裁一张合格竖版海报。
 * - 有码：JavBus / JavRate 的展开图正面在右半边，固定右侧裁剪（与「裁剪封面」的右半边规则一致）；
 * - 无码：背景图是横版截图，交给人脸模式（无人脸时居中）。
 * 与 cropPoster 的差别：不尝试 DMM 高清封面（那张是横版展开图，做封面比例不对）。
 */
export async function cropPosterFromFanart(movieInfo: MovieListItem): Promise<void> {
    if (movieInfo.uncensored) {
        await cropPosterByMode(movieInfo, 'face')
        return
    }
    await cropPosterByMode(movieInfo, 'right')
}

/**
 * 检测背景图中的所有人脸，返回相对坐标，供前端叠加供用户选择。
 */
export async function detectFanartFaces(movieInfo: MovieListItem): Promise<{ width: number; height: number; faces: (FaceRect & { confidence: number })[] }> {
    const fanartPath = resolveItemImage(movieInfo, 'fanart')
    if (!fanartPath) throw new Error('背景图不存在')
    const buffer = await fs.readFile(fanartPath)
    const img = await loadImageAuto(buffer)
    if (!faceAPI.nets.ssdMobilenetv1.isLoaded) {
        await initFaceApi()
    }
    const canvas = createCanvas(img.width, img.height)
    canvas.getContext('2d').drawImage(img, 0, 0)
    const inputTensor = faceAPI.tf.browser.fromPixels(canvas as unknown as HTMLCanvasElement)
    try {
        const detections = await faceAPI.detectAllFaces(inputTensor, new faceAPI.SsdMobilenetv1Options({ minConfidence: 0.3, maxResults: 10 }))
        return {
            width: img.width,
            height: img.height,
            faces: detections.map((detection) => ({
                x: detection.box.x / img.width,
                y: detection.box.y / img.height,
                width: detection.box.width / img.width,
                height: detection.box.height / img.height,
                confidence: detection.score
            }))
        }
    } finally {
        inputTensor.dispose()
    }
}

/**
 * 从背景图中基于人脸识别截取封面图
 * @param {影片信息类} 影片信息 影片信息对象
 * @param {boolean} 是否覆盖 是否覆盖已存在的文件
 * @returns {Promise<void>}
 */
const cropPosterInner = async (movieInfo: MovieListItem, shouldOverwrite = false): Promise<void> => {
    try {
        const posterPath = join(movieInfo.folder, imageName(movieInfo, 'poster'))
        // 检查封面图是否存在
        try {
            await fs.access(posterPath)
            if (!shouldOverwrite) {
                debug('封面图已存在，无需生成！')
                return
            }
        } catch {
            // 封面图不存在，继续处理
        }
        if (!movieInfo.uncensored) {
            if (await tryDownloadHdCover(movieInfo.code, posterPath)) {
                return
            }
        }
        if (!globalState.scrapeSettings.enableFaceCrop) {
            return
        }
        const fanartPath = join(movieInfo.folder, imageName(movieInfo, 'fanart'))
        // 检查背景图是否存在
        try {
            await fs.access(fanartPath)
        } catch {
            throw new Error(`背景图不存在：${fanartPath}`)
        }
        // 读取并解码背景图
        const imageBuffer = await fs.readFile(fanartPath)
        const img = await loadImageAuto(imageBuffer)
        const { width: bgWidth, height: bgHeight } = img
        debug(`背景图原始尺寸：${bgWidth}x${bgHeight}`)

        // 计算封面图尺寸（高度 = 背景图高度，宽度 = 高度 * 0.7029702970297）
        const coverHeight = bgHeight
        const coverWidth = Math.round(coverHeight * 0.7029702970297)
        debug(`封面图目标尺寸：${coverWidth}x${coverHeight}`)

        let startX = 0
        let startY = 0
        // 判断是否有码片
        if (!movieInfo.uncensored) {
            // 直接裁剪右半边为封面图
            startX = bgWidth - coverWidth
            startY = 0
        } else {
            // 加载人脸识别模型（如果未加载）
            if (!faceAPI.nets.ssdMobilenetv1.isLoaded) {
                await initFaceApi()
            }
            // face-api 的 Node 入口不接受 canvas.Image，需先转成 tf.Tensor3D
            const canvas = createCanvas(bgWidth, bgHeight)
            canvas.getContext('2d').drawImage(img, 0, 0)
            const inputTensor = faceAPI.tf.browser.fromPixels(canvas as unknown as HTMLCanvasElement)
            let detection
            try {
                // 识别人脸（只检测最高置信度的人脸）
                detection = await faceAPI.detectSingleFace(
                    inputTensor,
                    new faceAPI.SsdMobilenetv1Options({
                        minConfidence: globalState.scrapeSettings.faceConfidence * 0.01, // 过滤低置信度结果
                        maxResults: 1 // 只取最可靠的人脸
                    })
                )
            } finally {
                inputTensor.dispose()
            }
            if (!detection) {
                console.warn('未检测到人脸，无法生成封面')
                // 计算中间区域起始坐标
                startX = (bgWidth - coverWidth) / 2
                startY = (bgHeight - coverHeight) / 2
            } else {
                // 获取人脸中心位置
                const faceBox = detection.box
                const faceCenterX = faceBox.x + faceBox.width / 2

                // 计算截取区域（确保人脸居中，且不超出原图范围）
                startX = faceCenterX - coverWidth / 2
                startY = 0

                // 边界处理：确保截取区域在原图范围内
                if (startX < 0) startX = 0
                if (startX + coverWidth > bgWidth) {
                    startX = bgWidth - coverWidth
                }
            }
        }
        await saveImageToFile(img, startX, startY, coverWidth, coverHeight, posterPath)
        markPosterReady(movieInfo)
        debug('截取封面图成功')
    } catch (error) {
        console.error('截取封面图失败：', error instanceof Error ? error.message : error)
        throw error
    }
}

/**
 * 常规刮削的封面生成：优先 DMM 高清封面，其次人脸 / 居中等距裁剪。
 *
 * 无论走哪条分支（已有封面直接跳过、DMM 下载、裁剪），收尾统一看一眼文件在不在 ——
 * 在就把 hasPoster / hasImages 标记同步过来。历史上只写文件不改标记，
 * 手动「生成海报」恢复封面后列表仍显示「无封面图」。
 */
export const cropPoster = async (movieInfo: MovieListItem, shouldOverwrite = false): Promise<void> => {
    await cropPosterInner(movieInfo, shouldOverwrite)
    if (movieInfo.folder && existsSync(join(movieInfo.folder, imageName(movieInfo, 'poster')))) markPosterReady(movieInfo)
}
