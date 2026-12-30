<!-- 从视频取一帧做背景图：浏览器能放就边看边截，放不了（mkv / HEVC）就退回服务端抽帧。 -->
<template>
    <ClientOnly>
        <TDialog v-model:visible="visible" header="从视频取一帧" width="900" confirm-btn="用这一帧" :loading="busy" @confirm="confirm" @close="visible = false">
            <div class="picker">
                <div ref="stageEl" class="picker-stage">
                    <video
                        v-if="!videoFailed"
                        ref="videoEl"
                        class="stage-video"
                        :style="mediaStyle"
                        :src="streamSrc"
                        muted
                        playsinline
                        preload="metadata"
                        @loadedmetadata="onMetadata"
                        @error="onVideoError"
                    />
                    <img v-else-if="serverFrame" class="stage-video" :style="mediaStyle" :src="serverFrame" alt="服务端抽帧预览" @load="onServerFrameLoad" @error="serverFrame = ''" />
                    <p v-else class="stage-note">{{ serverModeTip }}</p>

                    <span v-if="!videoFailed" class="stage-badge">拖动进度条挑选画面</span>
                </div>

                <div class="picker-bar">
                    <span class="time-readout">{{ clock }}</span>
                    <input v-model.number="time" type="range" min="0" :max="Math.max(1, Math.floor(duration))" step="0.5" class="time-range" :disabled="busy" />
                    <span class="time-total">{{ clockOf(duration) }}</span>
                </div>

                <div class="picker-actions">
                    <p class="picker-note">
                        {{ note }}
                    </p>
                    <div class="picker-buttons">
                        <TButton size="small" variant="outline" :title="`当前 ${rotation}°，点击顺时针转 90°`" @click="rotate">旋转 {{ rotation }}°</TButton>
                    </div>
                </div>
            </div>
        </TDialog>
    </ClientOnly>
</template>

<script setup lang="ts">
import type { FetchOptions } from 'nuxt/app'
const props = defineProps<{ movie: MovieListItem | null }>()
const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{ saved: [] }>()

const busy = useLoading()
const videoEl = ref<HTMLVideoElement | null>(null)
/** 浏览器放不了这个文件时改走服务端抽帧 */
const videoFailed = ref(false)
const serverFrame = ref('')
const duration = ref(0)
const time = ref(0)
/** 旋转角度（0/90/180/270）：竖拍视频常见，转过来再截 */
const rotation = ref(0)
const stageEl = ref<HTMLElement | null>(null)
const stageSize = ref({ w: 0, h: 0 })
/** 当前画面的原始像素尺寸（服务端抽帧时是图片尺寸） */
const intrinsic = ref({ w: 0, h: 0 })

/** 预览的缩放：转过 90° 后视觉宽高互换，要按容器重新算才能不溢出 */
const mediaStyle = computed(() => {
    const rot = rotation.value
    if (!rot) return {}
    const { w: sw, h: sh } = stageSize.value
    const { w: vw, h: vh } = intrinsic.value
    if (!sw || !sh || !vw || !vh) return { transform: `rotate(${rot}deg)` }
    const swap = rot % 180 !== 0
    const scale = Math.min(sw / (swap ? vh : vw), sh / (swap ? vw : vh))
    return {
        width: `${Math.round(vw * scale)}px`,
        height: `${Math.round(vh * scale)}px`,
        maxWidth: 'none',
        maxHeight: 'none',
        transform: `rotate(${rot}deg)`
    }
})

const measureStage = (): void => {
    const el = stageEl.value
    if (!el) return
    const rect = el.getBoundingClientRect()
    stageSize.value = { w: Math.round(rect.width), h: Math.round(rect.height) }
}

/** 顺时针 90° 循环 */
const rotate = (): void => {
    rotation.value = (rotation.value + 90) % 360
}

const movieKey = computed(() => (props.movie ? String(props.movie.uid ?? props.movie.id) : ''))
const streamSrc = computed(() => (movieKey.value ? `/api/movie/stream?key=${encodeURIComponent(movieKey.value)}&part=0` : ''))

/** 背景图最终按 16:9 的横版使用，提示文字别写成「截图」那么含糊 */
const note = computed(() => {
    if (videoFailed.value) return `${serverModeTip.value} 点「用这一帧」保存当前画面。`
    return '播放或拖动进度条找画面，预览即最终效果，点「用这一帧」直接保存。'
})

const serverModeTip = computed(() => {
    if (!serverFrame.value) return '浏览器放不了这个编码，正在用服务端抽帧…'
    return '浏览器放不了这个编码，已改成服务端抽帧：拖进度条选时间点即可。'
})

const clockOf = (seconds: number): string => {
    if (!Number.isFinite(seconds) || seconds <= 0) return '00:00'
    const total = Math.floor(seconds)
    const mm = String(Math.floor(total / 60)).padStart(2, '0')
    const ss = String(total % 60).padStart(2, '0')
    return `${mm}:${ss}`
}
const clock = computed(() => clockOf(time.value))

/** 时长：优先用已探测的分集信息，避免为了读元数据再拉一遍视频 */
const loadDuration = async (): Promise<void> => {
    const key = movieKey.value
    if (!key) return
    try {
        const res = await $fetch<{ parts?: { duration?: number }[] }>('/api/movie/play', { query: { key } } as FetchOptions)
        const seconds = Number(res.parts?.[0]?.duration) || 0
        if (seconds > 0) duration.value = seconds
    } catch {
        /* 拿不到就等 loadedmetadata 自己填 */
    }
}

const onMetadata = (): void => {
    const el = videoEl.value
    if (!el) return
    intrinsic.value = { w: el.videoWidth, h: el.videoHeight }
    measureStage()
    if (Number.isFinite(el.duration) && el.duration > 0) duration.value = el.duration
    // 默认停在 20% 处：片头常是黑场或台标，先给一个大概率有画面的位置
    time.value = Math.round(Math.min(duration.value * 0.2, Math.max(0, duration.value - 1)))
    seekTo(time.value)
}

const seekTo = (seconds: number): void => {
    const el = videoEl.value
    if (!el || !Number.isFinite(seconds)) return
    try {
        el.currentTime = seconds
    } catch {
        /* 元数据还没就绪，下次 load 会带上 */
    }
}

watch(time, (value) => {
    if (videoFailed.value) {
        scheduleServerFrame(value)
        return
    }
    seekTo(value)
})

/* ---------- 服务端抽帧兜底：拖动时防抖，别每 0.5 秒开一个 ffmpeg ---------- */
let serverTimer: ReturnType<typeof setTimeout> | null = null
const scheduleServerFrame = (seconds: number): void => {
    if (serverTimer) clearTimeout(serverTimer)
    serverTimer = setTimeout(() => {
        serverFrame.value = frameUrl(seconds, 1280)
    }, 260)
}

const frameUrl = (seconds: number, width: number): string =>
    `/api/image/frame?key=${encodeURIComponent(movieKey.value)}&part=0&exact=1&w=${width}&t=${encodeURIComponent(String(seconds))}&v=${Date.now()}`

const onVideoError = (): void => {
    videoFailed.value = true
    // 放不了就从当前位置取一张服务端截图当预览
    void loadServerPreview()
}

const loadServerPreview = async (): Promise<void> => {
    if (!duration.value) await loadDuration()
    if (!duration.value) {
        serverFrame.value = ''
        return
    }
    time.value = Math.min(Math.round(duration.value * 0.2), Math.max(0, duration.value - 1))
    serverFrame.value = frameUrl(time.value, 1280)
}

const onServerFrameLoad = (event: Event): void => {
    const img = event.target as HTMLImageElement
    intrinsic.value = { w: img.naturalWidth, h: img.naturalHeight }
    measureStage()
}

/*
 * 统一出图：旋转 + 等比例放进 16:9 画布，多出来的地方补黑边。
 * 背景图是横版用的，竖屏帧直接存进去会被拉成一条，所以这里定死 16:9。
 */
const OUT_W = 1600
const OUT_H = 900

const renderToDataUrl = (source: CanvasImageSource, w: number, h: number): string => {
    const canvas = document.createElement('canvas')
    canvas.width = OUT_W
    canvas.height = OUT_H
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('画布不可用')
    // 先铺黑：竖屏帧两侧、以及其他比例多出来的边，都靠它填
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, OUT_W, OUT_H)

    const rot = rotation.value
    // 与预览共用同一套几何：转过 90° 宽高互换，等比缩进画布，剩下的地方留黑
    const { scale } = fitFrame(rot, w, h, OUT_W, OUT_H)
    ctx.save()
    ctx.translate(OUT_W / 2, OUT_H / 2)
    ctx.rotate((rot * Math.PI) / 180)
    ctx.drawImage(source, (-w * scale) / 2, (-h * scale) / 2, w * scale, h * scale)
    ctx.restore()
    return canvas.toDataURL('image/jpeg', 0.92)
}

/* ---------- 取帧 ---------- */
/** 服务端抽 1920 宽的一帧，交给 renderToDataUrl 做旋转 + 16:9 补黑边 */
const captureFromServer = async (): Promise<string> => {
    if (!duration.value) throw new Error('还没读到视频时长，稍等一下再试')
    const target = Math.min(Math.max(0, time.value), Math.max(0, duration.value - 0.2))
    const res = await fetch(frameUrl(target, 1920))
    if (!res.ok) throw new Error('服务端抽帧失败')
    const blob = await res.blob()
    const bitmap = await createImageBitmap(blob)
    try {
        // 服务端给的是已经定宽的帧，转成位图后走和浏览器取帧完全相同的出图路径
        return renderToDataUrl(bitmap, bitmap.width, bitmap.height)
    } finally {
        bitmap.close()
    }
}

/**
 * 截取当前预览所见的一帧，返回 dataURL。
 * 浏览器能解码就直接画 video（旋转即时生效、所见即所得），放不了再退回服务端抽帧。
 */
const captureFrame = async (): Promise<string> => {
    if (!videoFailed.value) {
        const el = videoEl.value
        if (el && el.videoWidth) return renderToDataUrl(el, el.videoWidth, el.videoHeight)
        // 还没解码出画面 —— 退回服务端抽帧
        videoFailed.value = true
        await loadServerPreview()
    }
    return captureFromServer()
}

/** 直接用当前预览的这一帧当背景图：截到的图与用户看到的完全一致 */
const confirm = async (): Promise<void> => {
    if (busy.value) return
    busy.value = true
    try {
        const dataUrl = await captureFrame()
        const res = await httpPost('/api/movie/image', { key: movieKey.value, kind: 'fanart', dataUrl })
        if (res.error) {
            MessagePlugin.error(res.msg || '保存背景图失败')
            return
        }
        MessagePlugin.success('背景图已更新')
        emit('saved')
        visible.value = false
    } catch (err) {
        MessagePlugin.error(err instanceof Error ? err.message : '截取这一帧失败，换个时间点试试')
    } finally {
        busy.value = false
    }
}

/*
 * 这个 watch 带 immediate，必须放在所有函数定义之后 —— 放在前面会在模块初始化时
 * 访问还没执行的 const（TDZ），打开就报 Cannot access 'loadDuration' before initialization。
 */
/* ---------- 打开 / 重置 ---------- */
watch(
    () => [visible.value, props.movie?.id] as const,
    () => {
        if (!visible.value || !props.movie) return
        videoFailed.value = false
        serverFrame.value = ''
        time.value = 0
        duration.value = 0
        rotation.value = 0
        intrinsic.value = { w: 0, h: 0 }
        measureStage()
        void loadDuration()
        nextTick(() => {
            const el = videoEl.value
            if (el) el.load()
            measureStage()
        })
    },
    { immediate: true }
)

let resizeObserver: ResizeObserver | null = null
onMounted(() => {
    if (stageEl.value && typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => measureStage())
        resizeObserver.observe(stageEl.value)
    }
})

onBeforeUnmount(() => {
    if (serverTimer) clearTimeout(serverTimer)
    resizeObserver?.disconnect()
})
</script>

<style scoped lang="less">
.picker {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.picker-stage {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 16 / 9;
    border-radius: var(--app-radius-md);
    background: #0b1013;
    overflow: hidden;

    video,
    img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        background: #0b1013;
    }

    /* 旋转时尺寸由 mediaStyle 直接给像素，transform-origin 居中才转得正 */
    .stage-video {
        transform-origin: center center;
        transition: transform 220ms cubic-bezier(0.2, 0.7, 0.2, 1);
    }
}

.stage-badge {
    position: absolute;
    left: 12px;
    bottom: 12px;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgb(8 12 14 / 62%);
    color: #e8ece9;
    font-size: 11.5px;
    letter-spacing: 0.02em;
    pointer-events: none;
}

.stage-note {
    margin: 0;
    padding: 0 24px;
    color: #b9c2bd;
    font-size: 13px;
    text-align: center;
}

.picker-bar {
    display: flex;
    align-items: center;
    gap: 12px;
}

.time-range {
    flex: 1;
    accent-color: var(--app-gold);
}

.time-readout {
    min-width: 52px;
    color: var(--app-ink);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
}

.time-total {
    min-width: 40px;
    color: var(--app-faint);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: right;
}

.picker-actions {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
}

.picker-note {
    margin: 0;
    color: var(--app-muted);
    font-size: 12px;
    line-height: 1.6;
}

.picker-buttons {
    display: flex;
    flex: none;
    gap: 8px;
}
</style>
