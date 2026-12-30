<!-- 裁剪封面弹窗：固定右半边 / AI 人脸 / 手动选框三种方式，视频整理页与媒体库详情共用。 -->
<template>
    <ClientOnly>
        <TDialog v-model:visible="visible" header="裁剪封面" width="880" confirm-btn="确认裁剪" @confirm="submitCrop" @opened="onOpened" @close="visible = false">
            <div class="crop-panel">
                <TRadioGroup :model-value="mode" class="crop-modes" @change="onModeChange">
                    <TRadioButton value="manual">手动裁剪</TRadioButton>
                    <TRadioButton value="right">固定裁右半边</TRadioButton>
                    <TRadioButton value="face">AI 识别人脸</TRadioButton>
                </TRadioGroup>
                <p class="crop-tip">{{ modeTip }}</p>

                <div ref="stage" class="crop-stage">
                    <img :src="fanartSrc" alt="" @load="onImageLoad" />
                    <!-- 人脸模式：把检测到的人脸叠在图上，点选要采纳的那张 -->
                    <template v-if="mode === 'face' && faces.length">
                        <div
                            v-for="(item, index) in faces"
                            :key="index"
                            class="face-box"
                            :class="{ 'is-selected': selectedFaceIndex === index }"
                            :style="faceBoxStyle(item)"
                            :title="`人脸 ${index + 1}（置信度 ${Math.round(item.confidence * 100)}%）`"
                            @mousedown.prevent.stop="selectedFaceIndex = index"
                        >
                            <span>{{ index + 1 }}</span>
                        </div>
                    </template>
                    <div v-if="mode === 'manual' && ready" class="crop-box" :style="boxStyle" @mousedown.prevent="startDrag">
                        <span class="crop-handle" @mousedown.prevent.stop="startResize" />
                    </div>
                    <div v-if="mode === 'right' && ready" class="crop-frame" :style="[rightCropStyle, PREVIEW_FRAME]">
                        <span class="crop-label">裁切范围</span>
                    </div>
                    <div v-if="mode === 'face' && ready" class="crop-frame" :style="[faceCropStyle, PREVIEW_FRAME]">
                        <span class="crop-label">裁切范围</span>
                    </div>
                </div>
            </div>
        </TDialog>
    </ClientOnly>
</template>

<script setup lang="ts">
/** 裁剪方式：右半边 / AI 人脸 / 手动选框 */
type CropMode = 'right' | 'face' | 'manual'

const props = defineProps<{ movie: MovieListItem | null }>()
const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{ cropped: [id: string] }>()

const loading = useLoading()

/** 竖版海报宽高比（宽 / 高），与后端保持一致 */
const POSTER_RATIO = 0.7029702970297
/** DVD 展开图中缝占背景图宽度的比例，与后端 SPINE_RATIO 保持一致 */
const SPINE_RATIO = 0.05

const mode = ref<CropMode>('manual')
/** 用户手动选过方式之后，打开新影片不再按有无码覆盖他的选择 */
let modeTouched = false

const onModeChange = (value: string | number): void => {
    mode.value = value as CropMode
    modeTouched = true
}
const fanartSrc = ref('')
const stage = ref<HTMLElement | null>(null)
/** 图片在预览区内的实际显示区域（object-fit: contain 会有留白） */
const imageRect = reactive({ left: 0, top: 0, width: 0, height: 0 })
const box = reactive({ x: 0, y: 0, w: 0, h: 0 })
const ready = ref(false)

const modeTip = computed(() => {
    if (mode.value === 'right') return '固定取背景图右半边裁成竖版封面，虚线框即实际裁出范围；DVD 展开图的中缝（约 5%）不会进入封面。'
    if (mode.value === 'face') return 'AI 检测出的人脸会叠在图上，点选要采纳的那张（金色为已选）；识别不到时退回中间区域。'
    return '选框默认已撑满高度，只能向内缩小；拖动选框移动位置，框内比例固定为竖版海报。'
})

/** 预览框样式直接内联绑定：嵌套在两层弹窗里时，类样式偶发不参与绘制 */
const PREVIEW_FRAME = {
    position: 'absolute',
    zIndex: '6',
    boxSizing: 'border-box',
    border: '4px solid #ffffff',
    background: 'rgba(183, 121, 31, 0.3)',
    boxShadow: 'inset 0 0 0 2px #b7791f, 0 0 0 1px rgba(0, 0, 0, 0.55)',
    pointerEvents: 'none'
} as const

const clampValue = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max)

/** 打开弹窗 / 切换影片时重置状态：默认方式按有无码选择 */
watch(
    () => [visible.value, props.movie?.id] as const,
    () => {
        const movie = props.movie
        if (!visible.value || !movie) return
        /*
         * 默认裁法按有没有码区分：
         * 有码片是 DVD 包装展开图（背面 + 中缝 + 正面），默认固定裁右半边才是正面；
         * 无码片多是横版截图，默认走人脸居中。
         * 以前这行被注释掉，弹窗停在「手动裁剪」的居中选框，有码片一确认就把中缝和背面裁进来。
         * 用户切到别的方式时保留当前选择，不每次重置。
         */
        if (!modeTouched && mode.value === 'manual') mode.value = movie.uncensored ? 'face' : 'right'
        ready.value = false
        faces.value = []
        selectedFaceIndex.value = 0
        fanartSrc.value = `/api/image/video?name=fanart&key=${encodeURIComponent(String(movie.uid ?? movie.id))}&v=${Date.now()}`
        if (mode.value === 'face') void loadFaces()
        ensureMeasured()
    },
    { immediate: true }
)

let measureTimer: ReturnType<typeof setTimeout> | null = null

/**
 * 反复尝试测量，直到量到有效尺寸。
 * 弹窗可能叠在另一个弹窗之上（媒体库详情 → 裁剪），展开动画、图片解码、布局都有延迟，
 * 一次性测量很容易拿到 0 宽，表现就是裁切框完全不显示。
 */
function ensureMeasured(attempt = 0): void {
    if (measureTimer) {
        clearTimeout(measureTimer)
        measureTimer = null
    }
    if (!visible.value) return
    const el = stage.value
    const img = el?.querySelector('img') as HTMLImageElement | null
    if (el && img && img.complete && img.naturalWidth) {
        const rect = img.getBoundingClientRect()
        if (rect.width >= 20 && rect.height >= 20) {
            measureStage(img, true)
            return
        }
    }
    if (attempt >= 20) return
    measureTimer = setTimeout(() => ensureMeasured(attempt + 1), 120)
}

/**
 * 测量预览区：算出图片真实显示区域并放置选框。
 * 必须放在弹窗展开动画结束后再测，否则拿到的是动画中的缩放尺寸，框会偏到左上角。
 */
const measureStage = (img: HTMLImageElement, reset: boolean): void => {
    const el = stage.value
    if (!el || !img.naturalWidth) return
    const stageRect = el.getBoundingClientRect()
    const imgRect = img.getBoundingClientRect()
    if (imgRect.width < 20 || imgRect.height < 20) return

    const scale = Math.min(imgRect.width / img.naturalWidth, imgRect.height / img.naturalHeight)
    const displayWidth = img.naturalWidth * scale
    const displayHeight = img.naturalHeight * scale
    imageRect.width = displayWidth
    imageRect.height = displayHeight
    // 以 img 元素为基准，stage 的 padding 与 contain 留白都会被算进去
    imageRect.left = imgRect.left - stageRect.left + (imgRect.width - displayWidth) / 2
    imageRect.top = imgRect.top - stageRect.top + (imgRect.height - displayHeight) / 2

    if (!reset) {
        ready.value = true
        return
    }

    // 初始即撑满高度：用户只需向内收，不会先因为框太小而拉不开
    let height = displayHeight
    let width = height * POSTER_RATIO
    // 背景图本身偏窄时，退化为按宽度撑满，保证框不出图
    if (width > displayWidth) {
        width = displayWidth
        height = width / POSTER_RATIO
    }
    box.w = width
    box.h = height
    box.x = (displayWidth - width) / 2
    box.y = (displayHeight - height) / 2
    ready.value = true
}

const onImageLoad = (): void => {
    ensureMeasured()
}

/** 弹窗展开动画结束后重测一次，修正动画期间的尺寸误差 */
const onOpened = (): void => {
    ensureMeasured()
}

/** 人脸检测结果（相对坐标），供叠加选择 */
interface FaceItem {
    x: number
    y: number
    width: number
    height: number
    confidence: number
}

const faces = ref<FaceItem[]>([])
const selectedFaceIndex = ref(0)
const facesLoading = ref(false)

const loadFaces = async (): Promise<void> => {
    const movie = props.movie
    if (!movie || facesLoading.value) return
    facesLoading.value = true
    const res = await httpGet<{ faces: FaceItem[] }>(`/api/video/faces?id=${encodeURIComponent(String(movie.uid ?? movie.id))}`)
    facesLoading.value = false
    if (res.error) {
        // 检测失败不打断裁剪，用户仍可选右手边或手动
        faces.value = []
        return
    }
    faces.value = res.faces || []
    selectedFaceIndex.value = 0
}

/** 人脸框在预览区的位置 */
const faceBoxStyle = (face: FaceItem): Record<string, string> => ({
    left: `${imageRect.left + face.x * imageRect.width}px`,
    top: `${imageRect.top + face.y * imageRect.height}px`,
    width: `${face.width * imageRect.width}px`,
    height: `${face.height * imageRect.height}px`
})

watch(mode, (value) => {
    if (value === 'face' && visible.value && !faces.value.length) {
        void loadFaces()
    }
})

const boxStyle = computed(() => ({
    left: `${imageRect.left + box.x}px`,
    top: `${imageRect.top + box.y}px`,
    width: `${box.w}px`,
    height: `${box.h}px`
}))

/**
 * 人脸模式的示意框，与后端一致：整图高度 + 海报比例宽度，水平以选中人脸为中心。
 * 未检测到人脸 / 未选时按图片中线居中，和后端的兜底行为相同。
 */
const faceCropStyle = computed(() => {
    const displayWidth = imageRect.width
    const displayHeight = imageRect.height
    const width = Math.min(displayHeight * POSTER_RATIO, displayWidth)
    const face = faces.value[selectedFaceIndex.value]
    const centerX = face ? (face.x + face.width / 2) * displayWidth : displayWidth / 2
    const left = clampValue(centerX - width / 2, 0, Math.max(0, displayWidth - width))
    return {
        left: `${imageRect.left + left}px`,
        top: `${imageRect.top}px`,
        width: `${width}px`,
        height: `${displayHeight}px`
    }
})

/**
 * 右半边模式的示意框，几何与后端 cropPosterByMode('right') 完全一致：
 * 起点 = 中线 + 半个中缝，宽度取海报比例，剩余宽度不足时改为收缩高度并垂直居中。
 */
const rightCropStyle = computed(() => {
    const displayWidth = imageRect.width
    const displayHeight = imageRect.height
    const spine = displayWidth * SPINE_RATIO
    const startX = displayWidth / 2 + spine / 2
    const width = Math.max(0, Math.min(displayHeight * POSTER_RATIO, displayWidth - startX))
    const height = Math.min(displayHeight, width / POSTER_RATIO)
    const top = (displayHeight - height) / 2
    return {
        left: `${imageRect.left + startX}px`,
        top: `${imageRect.top + top}px`,
        width: `${width}px`,
        height: `${height}px`
    }
})

// 拖拽 / 缩放统一挂在 window 上，鼠标移出选框也不会中断
let dragStart: { x: number; y: number; boxX: number; boxY: number } | null = null
let resizeStart: { x: number; width: number } | null = null

const onDragMove = (event: MouseEvent): void => {
    if (!dragStart) return
    box.x = clampValue(dragStart.boxX + (event.clientX - dragStart.x), 0, imageRect.width - box.w)
    box.y = clampValue(dragStart.boxY + (event.clientY - dragStart.y), 0, imageRect.height - box.h)
}
const endDrag = (): void => {
    dragStart = null
    window.removeEventListener('mousemove', onDragMove)
    window.removeEventListener('mouseup', endDrag)
}
const startDrag = (event: MouseEvent): void => {
    dragStart = { x: event.clientX, y: event.clientY, boxX: box.x, boxY: box.y }
    window.addEventListener('mousemove', onDragMove)
    window.addEventListener('mouseup', endDrag)
}

const onResizeMove = (event: MouseEvent): void => {
    if (!resizeStart) return
    // 上限按整张图计算，而不是「图高 - 当前 y」，否则框贴近底部时几乎无法放大
    let width = clampValue(resizeStart.width + (event.clientX - resizeStart.x), 40, imageRect.width)
    let height = width / POSTER_RATIO
    if (height > imageRect.height) {
        height = imageRect.height
        width = height * POSTER_RATIO
    }
    box.w = width
    box.h = height
    // 放大后若越界，把框推回图内（左上角为锚点）
    box.x = clampValue(box.x, 0, imageRect.width - width)
    box.y = clampValue(box.y, 0, imageRect.height - height)
}
const endResize = (): void => {
    resizeStart = null
    window.removeEventListener('mousemove', onResizeMove)
    window.removeEventListener('mouseup', endResize)
}
const startResize = (event: MouseEvent): void => {
    resizeStart = { x: event.clientX, width: box.w }
    window.addEventListener('mousemove', onResizeMove)
    window.addEventListener('mouseup', endResize)
}

/** 提交裁剪：手动模式把选框换算成 0-1 比例交给后端 */
const submitCrop = async (): Promise<void> => {
    const movie = props.movie
    if (!movie) return
    if (mode.value === 'manual' && !ready.value) return

    const body: {
        id: string
        mode: CropMode
        box?: { x: number; y: number; width: number; height: number }
        faceBox?: { x: number; y: number; width: number; height: number }
    } = {
        id: movie.id,
        mode: mode.value
    }
    if (mode.value === 'manual') {
        body.box = {
            x: box.x / imageRect.width,
            y: box.y / imageRect.height,
            width: box.w / imageRect.width,
            height: box.h / imageRect.height
        }
    }
    if (mode.value === 'face' && faces.value.length) {
        const face = faces.value[selectedFaceIndex.value]
        if (face) {
            body.faceBox = { x: face.x, y: face.y, width: face.width, height: face.height }
        }
    }

    loading.value = true
    const res = await httpPost('/api/video/crop', body)
    loading.value = false
    if (res.error) {
        MessagePlugin.error(res.msg)
        return
    }
    visible.value = false
    await MessagePlugin.success(res.msg)
    emit('cropped', movie.id)
}
</script>

<style scoped>
/* 裁剪弹窗：三个方式 + 背景图预览 / 手动选框 */
.crop-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.crop-tip {
    margin: 0;
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.6;
}

.crop-stage {
    position: relative;
    box-sizing: border-box;
    /* 高度随视口收缩，避免小屏笔记本上弹窗底部（含确认按钮）被挤出屏幕 */
    height: clamp(240px, 52vh, 554px);
    padding: 10px;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: #0f1416;
}

.crop-stage img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    user-select: none;
    -webkit-user-drag: none;
}

/* 选框外部压暗，内部保留十字辅助线 */
.crop-box {
    position: absolute;
    z-index: 3;
    border: 2px solid #fff;
    box-shadow: 0 0 0 9999px rgb(0 0 0 / 55%);
    cursor: move;
}

.crop-box::before,
.crop-box::after {
    position: absolute;
    background: rgb(255 255 255 / 25%);
    content: '';
}

.crop-box::before {
    top: 50%;
    right: 0;
    left: 0;
    height: 1px;
}

.crop-box::after {
    top: 0;
    bottom: 0;
    left: 50%;
    width: 1px;
}

/* 人脸候选框：粗虚线 + 明暗描边，亮背景上也能看清；选中后转金色实线 */
.face-box {
    position: absolute;
    z-index: 4;
    border: 2px dashed rgb(255 255 255 / 92%);
    border-radius: 4px;
    background: rgb(255 255 255 / 6%);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 55%),
    inset 0 0 0 1px rgb(0 0 0 / 35%);
    cursor: pointer;
    transition: border-color 120ms ease,
    background 120ms ease;
}

.face-box:hover {
    border-color: #fff;
    background: rgb(255 255 255 / 14%);
}

.face-box span {
    position: absolute;
    top: -19px;
    left: -2px;
    padding: 0 6px;
    border: 1px solid rgb(255 255 255 / 45%);
    border-radius: 3px;
    background: rgb(0 0 0 / 72%);
    color: #fff;
    font-size: 11px;
    line-height: 17px;
}

.face-box.is-selected {
    border: 2px solid var(--app-gold);
    background: rgb(255 214 102 / 16%);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 55%),
    0 0 14px rgb(255 214 102 / 45%);
}

.face-box.is-selected span {
    border-color: var(--app-gold);
    background: var(--app-gold);
    color: #2a1e00;
    font-weight: 600;
}

/* 右半边 / 人脸模式的示意框：只展示裁切范围，不可拖动 */
/* 素材本身花花绿绿，虚线细框容易看不见，这里用实线 + 内外描边压住背景 */
/* 预览框走内联样式（见 PREVIEW_FRAME），这里只留定位容器 */

.crop-label {
    position: absolute;
    top: 6px;
    left: 6px;
    padding: 0 6px;
    border-radius: 3px;
    background: rgb(0 0 0 / 66%);
    color: var(--app-gold);
    font-size: 11px;
    line-height: 17px;
    white-space: nowrap;
}

.crop-handle {
    position: absolute;
    z-index: 5;
    right: -6px;
    bottom: -6px;
    width: 14px;
    height: 14px;
    border: 1px solid #fff;
    border-radius: 3px;
    background: rgb(255 255 255 / 85%);
    cursor: nwse-resize;
}
</style>
