<!--
  全屏播放器：原生 video 播放 + 自绘控制条。
  支持倍速、拖动进度、音量、分集切换、全屏、断点续播与键盘快捷键。
-->
<template>
    <ClientOnly>
        <Teleport to="body">
            <div v-if="visible" ref="rootRef" class="player" :class="{ 'is-idle': idle, 'is-fullscreen': isFullscreen }" @pointermove="wake">
                <video
                    ref="videoRef"
                    class="player-video"
                    :src="videoSrc"
                    playsinline
                    preload="metadata"
                    @click="togglePlay"
                    @dblclick="toggleFullscreen"
                    @loadedmetadata="onLoadedMetadata"
                    @timeupdate="onTimeUpdate"
                    @progress="onProgress"
                    @play="onPlay"
                    @pause="onPause"
                    @waiting="buffering = true"
                    @playing="onPlaying"
                    @canplay="onPlaying"
                    @ended="onEnded"
                    @error="onVideoError"
                />

                <!-- 中间的大播放键：暂停时出现，也是自动播放被拦截时的兜底入口 -->
                <button v-if="ready && !playing && !buffering" type="button" class="player-center" @click="togglePlay">
                    <PlayCircleFilledIcon />
                </button>

                <div v-if="loading" class="player-layer">
                    <LoadingIcon class="spin" />
                    <span>正在读取视频…</span>
                </div>
                <div v-else-if="loadError" class="player-layer is-error">
                    <span>{{ loadError }}</span>
                    <NuxtLink v-if="concurrencyError" to="/system/tasks" class="player-error-link">去「控制台 → 任务 → 正在播放」关闭 →</NuxtLink>
                    <small>{{ movie?.folder || '影片尚未归档' }}</small>
                </div>
                <div v-else-if="buffering" class="player-layer is-buffer"><LoadingIcon class="spin" /></div>

                <header class="player-top">
                    <div class="player-meta">
                        <span class="player-code code-text">{{ movie?.code || '未命名' }}</span>
                        <strong class="player-title">{{ movie?.title || movie?.fileName }}</strong>
                        <!-- 非 1 倍速时常驻提示，避免忘了自己调过速度 -->
                        <span v-if="rate !== 1" class="player-rate-chip">{{ rateLabel }}</span>
                        <!-- 转码 / 重封装状态：清楚标出当前不是原画 -->
                        <span v-if="transcoding" class="player-mode-chip" :title="`${modeLabel}${encoderLabel && streamMode === 'transcode' ? ' · ' + encoderLabel : ''}`">
                            {{ modeLabel }}<i v-if="encoderShort && streamMode === 'transcode'" class="codec">· {{ encoderShort }}</i>
                        </span>
                    </div>
                    <div v-if="parts.length > 1" class="player-parts">
                        <button v-for="part in parts" :key="part.index" type="button" :class="{ 'is-active': part.index === partIndex }" @click="switchPart(part.index)">
                            {{ part.label }}
                        </button>
                    </div>
                </header>

                <!-- 关闭按钮常驻右上角，不随控制条 idle 淡出 -->
                <button type="button" class="icon-btn is-close" title="关闭（Esc）" @click="close">
                    <CloseIcon />
                </button>

                <footer class="player-bottom">
                    <div ref="trackRef" class="player-track" @pointerdown.prevent="startSeek">
                        <span class="track-buffer" :style="{ width: `${bufferedPercent}%` }" />
                        <span class="track-played" :style="{ width: `${playedPercent}%` }" />
                        <span class="track-knob" :style="{ left: `${playedPercent}%` }" />
                    </div>

                    <div class="player-controls">
                        <button type="button" class="icon-btn is-main" :title="playing ? '暂停（空格）' : '播放（空格）'" @click="togglePlay">
                            <PauseIcon v-if="playing" />
                            <PlayIcon v-else />
                        </button>

                        <span class="player-time code-text">{{ currentLabel }} <i>/</i> {{ durationLabel }}</span>

                        <span class="player-gap" />

                        <div class="player-volume">
                            <button type="button" class="icon-btn" :title="muted ? '取消静音（M）' : '静音（M）'" @click="toggleMute">
                                <SoundMuteIcon v-if="muted || volume === 0" />
                                <SoundHighIcon v-else />
                            </button>
                            <input v-model.number="volume" type="range" min="0" max="1" step="0.05" aria-label="音量" @input="onVolumeInput" />
                        </div>

                        <button type="button" class="player-rate" title="播放速度" @click="rateMenuOpen = !rateMenuOpen; audioMenuOpen = false; subtitleMenuOpen = false">
                            {{ rateLabel }}
                        </button>

                        <!-- 音轨：多轨时出现，切换走服务端重新封流 -->
                        <button
                            v-if="audioTracks.length > 1"
                            type="button"
                            class="player-rate is-track"
                            title="音轨"
                            @click="audioMenuOpen = !audioMenuOpen; subtitleMenuOpen = false; rateMenuOpen = false"
                        >
                            {{ audioLabel }}
                        </button>

                        <!-- 字幕：有可用字幕时出现 -->
                        <button
                            v-if="subtitleTracks.length"
                            type="button"
                            class="player-rate is-track"
                            :class="{ 'is-on': subtitleId }"
                            title="字幕"
                            @click="subtitleMenuOpen = !subtitleMenuOpen; audioMenuOpen = false; rateMenuOpen = false"
                        >
                            {{ subtitleId ? '字幕开' : '字幕' }}
                        </button>

                        <!-- 画质：原画 / 重封装 / 转码，以及转码的分辨率与质量档 -->
                        <button
                            v-if="canTranscode"
                            type="button"
                            class="player-mode"
                            :class="{ 'is-on': transcoding }"
                            :title="qualityTitle"
                            @click="openQualityMenu"
                        >
                            <Transform2Icon />
                            <span>{{ qualityButtonLabel }}</span>
                        </button>

                        <!-- 播放信息：实时帧率、码率、缓冲与编解码明细 -->
                        <button type="button" class="icon-btn" :class="{ 'is-on': statsOpen }" title="播放信息（I）" @click="toggleStats">
                            <InfoCircleIcon />
                        </button>

                        <button type="button" class="icon-btn" :title="isFullscreen ? '退出全屏（F）' : '全屏（F）'" @click="toggleFullscreen">
                            <FullscreenExitIcon v-if="isFullscreen" />
                            <FullscreenIcon v-else />
                        </button>
                    </div>

                    <transition name="pop">
                        <div v-if="rateMenuOpen" class="rate-menu">
                            <span class="rate-title">播放速度</span>
                            <div class="rate-list">
                                <button v-for="option in RATE_OPTIONS" :key="option" type="button" :class="{ 'is-active': option === rate }" @click="setRate(option)">
                                    {{ option === 1 ? '正常' : `${option}x` }}
                                </button>
                            </div>
                            <p class="rate-hint">快捷键：[ 减速 · ] 加速</p>
                        </div>
                    </transition>

                    <!-- 音轨菜单 -->
                    <transition name="pop">
                        <div v-if="audioMenuOpen" class="rate-menu is-tracks">
                            <span class="rate-title">音轨</span>
                            <div class="track-list">
                                <button
                                    v-for="track in audioTracks"
                                    :key="track.ordinal"
                                    type="button"
                                    :class="{ 'is-active': track.ordinal === audioOrdinal }"
                                    @click="selectAudio(track.ordinal)"
                                >
                                    <span>{{ track.title || track.language || `轨道 ${track.ordinal + 1}` }}</span>
                                    <small>{{ track.codec }}{{ track.channels ? ` · ${track.channels}ch` : '' }}</small>
                                </button>
                            </div>
                            <p class="rate-hint">切换音轨会重新封流，并从当前位置继续</p>
                        </div>
                    </transition>

                    <!-- 字幕菜单 -->
                    <transition name="pop">
                        <div v-if="subtitleMenuOpen" class="rate-menu is-tracks">
                            <span class="rate-title">字幕</span>
                            <div class="track-list">
                                <button type="button" :class="{ 'is-active': !subtitleId }" @click="selectSubtitle(null)">
                                    <span>关闭字幕</span>
                                    <small>不显示</small>
                                </button>
                                <button
                                    v-for="track in subtitleTracks"
                                    :key="track.id"
                                    type="button"
                                    :class="{ 'is-active': track.id === subtitleId }"
                                    @click="selectSubtitle(track)"
                                >
                                    <span>{{ track.label }}</span>
                                    <small>{{ track.language || track.source }}</small>
                                </button>
                            </div>
                        </div>
                    </transition>

                    <!-- 画质菜单：播放方式 / 输出分辨率 / 质量档 -->
                    <transition name="pop">
                        <div v-if="qualityMenuOpen" class="rate-menu is-quality">
                            <span class="rate-title">播放方式</span>
                            <div class="rate-list is-three">
                                <button type="button" :class="{ 'is-active': !transcoding }" @click="setRoute('direct')">原画</button>
                                <button type="button" :class="{ 'is-active': transcoding && streamMode === 'remux' }" @click="setRoute('remux')">重封装</button>
                                <button type="button" :class="{ 'is-active': transcoding && streamMode === 'transcode' }" @click="setRoute('transcode')">转码</button>
                            </div>

                            <span class="rate-title is-spaced">输出分辨率<span v-if="!transcodeActive" class="rate-note">未生效</span></span>
                            <div class="rate-list" :class="{ 'is-pending': !transcodeActive }">
                                <button
                                    v-for="option in HEIGHT_OPTIONS"
                                    :key="option.value"
                                    type="button"
                                    :class="{ 'is-active': option.value === transcodeHeight }"
                                    @click="setHeight(option.value)"
                                >
                                    {{ option.label }}
                                </button>
                            </div>

                            <span class="rate-title is-spaced">质量档<span v-if="!transcodeActive" class="rate-note">未生效</span></span>
                            <div class="rate-list is-three" :class="{ 'is-pending': !transcodeActive }">
                                <button
                                    v-for="option in QUALITY_OPTIONS"
                                    :key="option.value"
                                    type="button"
                                    :class="{ 'is-active': option.value === transcodeQuality }"
                                    :title="option.hint"
                                    @click="setQuality(option.value)"
                                >
                                    {{ option.label }}
                                </button>
                            </div>
                            <p class="rate-hint">分辨率与质量只影响转码，切换后从当前位置续播</p>
                        </div>
                    </transition>

                    <!-- 播放信息：实时帧率 / 码率 / 缓冲与编解码明细 -->
                    <transition name="pop">
                        <div v-if="statsOpen" class="stats-panel">
                            <div class="stats-head">
                                <span class="stats-title">播放信息</span>
                                <button type="button" class="stats-close" title="关闭（I）" @click="statsOpen = false"><CloseIcon /></button>
                            </div>

                            <div class="stats-group">
                                <span class="stats-label">媒体</span>
                                <dl class="stats-grid">
                                    <dt>容器</dt>
                                    <dd>{{ containerLabel }}</dd>
                                    <dt>视频</dt>
                                    <dd>{{ videoSummary }}</dd>
                                    <dt>音频</dt>
                                    <dd>{{ audioSummary }}</dd>
                                    <dt>字幕</dt>
                                    <dd>{{ subtitleSummary }}</dd>
                                </dl>
                            </div>

                            <div class="stats-group">
                                <span class="stats-label">播放</span>
                                <dl class="stats-grid">
                                    <dt>方式</dt>
                                    <dd :class="{ 'is-gold': transcoding }">{{ statsRouteLabel }}</dd>
                                    <template v-if="transcodeActive">
                                        <dt>编码器</dt>
                                        <dd>{{ encoderLabel }}</dd>
                                    </template>
                                    <dt>输出</dt>
                                    <dd>{{ stats.output }}</dd>
                                    <dt>进度</dt>
                                    <dd>{{ currentLabel }} / {{ durationLabel }}</dd>
                                </dl>
                            </div>

                            <div class="stats-group">
                                <span class="stats-label">实时</span>
                                <dl class="stats-grid">
                                    <dt>帧率</dt>
                                    <dd>{{ stats.fps }}</dd>
                                    <dt>丢帧</dt>
                                    <dd>{{ stats.dropped }}</dd>
                                    <dt>码率</dt>
                                    <dd>{{ stats.bitrate }}</dd>
                                    <dt>缓冲</dt>
                                    <dd>{{ stats.buffer }}</dd>
                                </dl>
                            </div>

                            <p class="stats-foot">{{ stats.measured ? '码率为转码流实测值' : '直连播放：码率取自文件探测值' }}</p>
                        </div>
                    </transition>
                </footer>

                <transition name="fade">
                    <div v-if="toast" class="player-toast">{{ toast }}</div>
                </transition>
            </div>
        </Teleport>
    </ClientOnly>
</template>

<script setup lang="ts">
import {
    CloseIcon,
    FullscreenExitIcon,
    FullscreenIcon,
    InfoCircleIcon,
    LoadingIcon,
    PauseIcon,
    PlayCircleFilledIcon,
    PlayIcon,
    SoundHighIcon,
    SoundMuteIcon,
    Transform2Icon
} from 'tdesign-icons-vue-next'
import type { FetchOptions } from 'nuxt/app'
import {
    RATE_OPTIONS,
    HEIGHT_OPTIONS,
    QUALITY_OPTIONS,
    IDLE_DELAY,
    RESUME_MIN,
    RESUME_TAIL,
    MSE_QUEUE_LIMIT,
    type PlaybackRoute,
    type TranscodeQuality,
    type PlayPart,
    type PlaySubtitleTrack,
    type PlayMeta,
    type StatsSnapshot
} from '../player/playerTypes.ts'
import { formatBitrate, formatTime } from '../player/playerFormat.ts'

const visible = usePlayerVisible()
const movie = usePlayerMovie()

const rootRef = ref<HTMLDivElement | null>(null)
const videoRef = ref<HTMLVideoElement | null>(null)
const trackRef = ref<HTMLDivElement | null>(null)

const meta = ref<PlayMeta | null>(null)
const partIndex = ref(0)
const loading = ref(false)
const loadError = ref('')
/** 并发满了要给可直接点进去的入口，否则「请先关闭其他播放」等于没说去哪关 */
const concurrencyError = computed(() => loadError.value.includes('同时转码已达'))
const buffering = ref(false)
const ready = ref(false)

/** 当前是否走服务端串流（remux / 转码）；为 false 时直接读原文件（支持 Range） */
const transcoding = ref(false)
/** 串流方式：remux 时视频不重编码，只换容器 / 转音频 */
const streamMode = ref<'direct' | 'remux' | 'transcode'>('direct')
/** 选中的音轨序号（a:0 / a:1…），切换后需要重新起流 */
const audioOrdinal = ref(0)
/** 选中的字幕 id；空串 = 关闭字幕 */
const subtitleId = ref('')
const audioMenuOpen = ref(false)
const subtitleMenuOpen = ref(false)
/** 转码流的起点（秒）；MSE 里同时作为 timestampOffset，让缓冲区间落在真实时间轴上 */
const startOffset = ref(0)
/** 拖拽进度条时的预览位置；松手才真正起流，避免拖一下开一堆 ffmpeg */
const seekPreview = ref<number | null>(null)
/** 从转码切回原画时的定位目标：等元数据就绪后再跳，避免被本地进度覆盖 */
const pendingSeek = ref<number | null>(null)
/** 每次起流递增；异步回调据此丢弃过期数据 */
let streamEpoch = 0

const playing = ref(false)
const currentTime = ref(0)
const fallbackDuration = ref(0)
const buffered = ref(0)
const volume = ref(1)
const muted = ref(false)
const rate = ref(1)
const rateMenuOpen = ref(false)
const isFullscreen = ref(false)
const idle = ref(false)
const toast = ref('')

/** video 元素的 src：直连地址、MSE 的 blob 地址，或空 */
const videoSrc = ref('')

const parts = computed(() => meta.value?.parts || [])
const currentPart = computed(() => parts.value[partIndex.value])
/**
 * 转码按钮是否可用：服务端有 ffmpeg，且系统设置里开着转码播放。
 * 只装 ffmpeg 不打开开关时，浏览器解不了的格式会直接报错，不会偷偷转码占 CPU。
 */
const canTranscode = computed(() => Boolean(meta.value?.transcode.available) && Boolean(meta.value?.transcode.defaultEnabled))

/** 播放器里的画质选择：默认跟系统设置，用户改过就记在本地 */
const transcodeQuality = ref<TranscodeQuality>('medium')
const transcodeHeight = ref<number>(0)
/** 画质菜单 / 播放信息面板 */
const qualityMenuOpen = ref(false)
const statsOpen = ref(false)

const qualityLabel = computed(() => ({ high: '高', medium: '中', low: '低' })[transcodeQuality.value] || '中')
/** 分辨率与质量档是否真的在生效：只换封装 / 原画时它们只是「记住了」 */
const transcodeActive = computed(() => transcoding.value && streamMode.value === 'transcode')
const heightLabel = computed(() => HEIGHT_OPTIONS.find((option) => option.value === transcodeHeight.value)?.label || '原尺寸')
/** 控制条上的短标签：原画 / 重封装 / 720p */
const qualityButtonLabel = computed(() => (!transcoding.value ? '原画' : streamMode.value === 'remux' ? '重封装' : heightLabel.value))
const qualityTitle = computed(() => {
    if (!transcoding.value) return '当前原画直连，点开可切换转码分辨率与质量'
    if (streamMode.value === 'remux') return '当前只换封装（视频不重新编码），点开可改成转码'
    return `实时转码：${heightLabel.value} · 质量${qualityLabel.value}（${encoderLabel.value}）`
})
/** 编码器短名：硬件转码时胶囊上标出来，方便和纯 CPU 区分 */
const encoderShort = computed(() => meta.value?.transcode.encoder?.short || '')
const encoderLabel = computed(() => meta.value?.transcode.encoder?.label || '')

/** 当前集的音轨 / 字幕列表 */
const audioTracks = computed(() => currentPart.value?.audioTracks || [])
const subtitleTracks = computed(() => (currentPart.value?.subtitleTracks || []).filter((track) => !track.bitmap))
const currentAudio = computed(() => audioTracks.value.find((track) => track.ordinal === audioOrdinal.value) || audioTracks.value[0])
const activeSubtitle = computed(() => subtitleTracks.value.find((track) => track.id === subtitleId.value) || null)
const audioLabel = computed(() => {
    const track = currentAudio.value
    if (!track) return '音轨'
    const name = track.title || track.language || `轨道 ${track.ordinal + 1}`
    return audioTracks.value.length > 1 ? name : '音轨'
})
/** 串流方式的中文短名，用于状态胶囊 */
const modeLabel = computed(() => (streamMode.value === 'remux' ? '重封装' : streamMode.value === 'transcode' ? `转码 ${heightLabel.value} · ${qualityLabel.value}` : '原画'))

/**
 * 这一集该走哪条路：先按容器 + 编码问浏览器本体，
 * 问不出来（缺编码信息）时才信服务端的建议；解不了再看转码是否可用。
 */
const routeFor = (part?: PlayPart): PlaybackRoute => {
    if (!part) return 'blocked'
    return decidePlaybackRoute({
        support: mediaPlaybackSupport({
            container: part.container,
            videoCodec: part.videoCodec,
            audioCodec: part.audioCodec,
            hasAudio: part.audioTracks.length > 0 || Boolean(part.audioCodec)
        }),
        serverDirect: part.directPlayable,
        serverMode: part.mode,
        transcodeAvailable: Boolean(meta.value?.transcode.available),
        transcodeEnabled: Boolean(meta.value?.transcode.defaultEnabled)
    })
}

/** 播不了时的说明：分开「没装 ffmpeg」和「没开转码」，直接告诉用户下一步做什么 */
const blockedReason = (part?: PlayPart): string => {
    const container = (part?.container || '').replace('.', '').toUpperCase()
    const format = [container, part?.videoCodec ? codecLabel(part.videoCodec) : ''].filter(Boolean).join(' / ') || '该格式'
    if (!meta.value?.transcode.available) return `浏览器无法直接播放 ${format}，服务端也没有可用的 ffmpeg`
    return `浏览器无法直接播放 ${format}。到「控制台 → 播放」打开「转码播放」后就能边转边看`
}

/* ---------- 播放信息面板：每秒采样一次 ---------- */
const stats = ref<StatsSnapshot>({ fps: '—', dropped: '—', bitrate: '—', buffer: '—', output: '—', measured: false })
let statsTimer: ReturnType<typeof setInterval> | null = null
let statsSample = { at: 0, frames: 0, dropped: 0, bytes: 0 }
/** MSE 收到的字节数；直连播放拿不到，只能退回文件码率 */
let receivedBytes = 0

/** 当前播放点之后已经缓冲了多少秒 */
const bufferedAhead = (video: HTMLVideoElement): number => {
    const ranges = video.buffered
    for (let index = 0; index < ranges.length; index += 1) {
        if (video.currentTime >= ranges.start(index) - 0.5 && video.currentTime <= ranges.end(index)) return ranges.end(index) - video.currentTime
    }
    return 0
}

const refreshStats = (): void => {
    const video = videoRef.value
    if (!video) return
    const now = performance.now()
    const gap = (now - statsSample.at) / 1000
    const quality = video.getVideoPlaybackQuality?.()
    const frames = Number(quality?.totalVideoFrames) || 0
    const dropped = Number(quality?.droppedVideoFrames) || 0
    const fresh = statsSample.at > 0 && gap > 0.2
    const fps = fresh && !video.paused ? (frames - statsSample.frames) / gap : 0
    const deltaBytes = fresh ? receivedBytes - statsSample.bytes : 0
    // 转码流按实际收到的字节算码率（和解码结果对得上），直连只能用文件探测值
    const measured = transcoding.value && deltaBytes > 0
    const bitrate = measured ? (deltaBytes * 8) / gap : currentPart.value?.bitrate || 0
    stats.value = {
        fps: fps > 0 ? `${fps.toFixed(1)} fps` : '—',
        dropped: frames ? `${dropped} / ${frames}` : '—',
        bitrate: formatBitrate(bitrate),
        buffer: `${bufferedAhead(video).toFixed(1)} 秒`,
        output: video.videoWidth ? `${video.videoWidth}×${video.videoHeight}` : '—',
        measured
    }
    statsSample = { at: now, frames, dropped, bytes: receivedBytes }
}

const startStats = (): void => {
    statsSample = { at: 0, frames: 0, dropped: 0, bytes: receivedBytes }
    refreshStats()
    if (statsTimer) clearInterval(statsTimer)
    statsTimer = setInterval(refreshStats, 1000)
}

const stopStats = (): void => {
    if (statsTimer) clearInterval(statsTimer)
    statsTimer = null
}

const toggleStats = (): void => {
    statsOpen.value = !statsOpen.value
    if (statsOpen.value) {
        qualityMenuOpen.value = false
        rateMenuOpen.value = false
        audioMenuOpen.value = false
        subtitleMenuOpen.value = false
    }
    wake()
}

watch(statsOpen, (open) => (open ? startStats() : stopStats()))

// 四个面板停在同一块位置：打开倍速 / 音轨 / 字幕时顺手收掉信息面板，避免互相盖住
watch([rateMenuOpen, audioMenuOpen, subtitleMenuOpen], (open) => {
    if (open.some(Boolean)) statsOpen.value = false
})
onBeforeUnmount(stopStats)

/** 面板里的静态信息 */
const containerLabel = computed(() => (currentPart.value?.container || '').replace('.', '').toUpperCase() || '未知')
const videoSummary = computed(() => {
    const part = currentPart.value
    if (!part) return '—'
    const size = part.width && part.height ? ` · ${part.width}×${part.height}` : ''
    return `${codecLabel(part.videoCodec)}${size}`
})
const audioSummary = computed(() => {
    const track = currentAudio.value
    if (!track) return '无音轨'
    const channels = track.channels ? ` ${track.channels}ch` : ''
    const extra = audioTracks.value.length > 1 ? ` · ${audioTracks.value.length} 轨可选` : ''
    return `${codecLabel(track.codec)}${channels}${extra}`
})
const subtitleSummary = computed(() => {
    if (activeSubtitle.value) return activeSubtitle.value.label
    return subtitleTracks.value.length ? `${subtitleTracks.value.length} 条可选` : '无'
})
const statsRouteLabel = computed(() => {
    if (!transcoding.value) return '原画直连'
    if (streamMode.value === 'remux') return '重封装（视频不重编码）'
    return `转码 ${heightLabel.value} · 质量${qualityLabel.value}`
})

/** 总时长：优先用 ffprobe 的结果（转码流自身拿不到 duration），探测失败时退回 video.duration */
const duration = computed(() => currentPart.value?.duration || fallbackDuration.value)

/** 转码起流地址：t 是起点秒，audio 是音轨序号，r 只是防止复用 */
const transcodeUrl = computed(() => {
    const id = movie.value?.id
    if (!id) return ''
    return `/api/movie/transcode?key=${encodeURIComponent(id)}&part=${partIndex.value}&t=${startOffset.value}&quality=${transcodeQuality.value}&height=${transcodeHeight.value}&audio=${audioOrdinal.value}&mode=${streamMode.value === 'remux' ? 'remux' : 'transcode'}&r=${streamEpoch}`
})

/** 当前播放位置（绝对秒）；MSE 下 currentTime 已经是绝对时间，未起流时退回起点 */
const absoluteTime = computed(() => (transcoding.value && currentTime.value < startOffset.value ? startOffset.value : currentTime.value))
/** 界面上显示的位置：拖拽时跟随手指，松手后回到真实进度 */
const shownTime = computed(() => seekPreview.value ?? absoluteTime.value)

const playedPercent = computed(() => (duration.value ? Math.min(100, (shownTime.value / duration.value) * 100) : 0))
const bufferedPercent = computed(() => (duration.value ? Math.min(100, (buffered.value / duration.value) * 100) : 0))
const rateLabel = computed(() => (rate.value === 1 ? '1.0x' : `${rate.value}x`))

const currentLabel = computed(() => formatTime(shownTime.value))
const durationLabel = computed(() => (duration.value ? formatTime(duration.value) : '--:--'))

/** 进度记忆按「影片 + 分集」分开存，存绝对时间，两种模式通用 */
const positionKey = computed(() => (movie.value?.id ? `vt-play-pos:${movie.value.id}:${partIndex.value}` : ''))

let idleTimer: ReturnType<typeof setTimeout> | null = null
let toastTimer: ReturnType<typeof setTimeout> | null = null
let lastSavedAt = 0
/** 上一次上报服务端进度的时间 */
let lastReportedAt = 0
let dragging = false

/* ---------- MSE 相关 ---------- */
let abortFetch: AbortController | null = null
let mediaSource: MediaSource | null = null
let sourceBuffer: SourceBuffer | null = null
/** 等待写入 SourceBuffer 的完整片段 */
let appendQueue: Uint8Array[] = []
/** moof 与紧跟的 mdat 要一起 append，先暂存 moof */
let pendingMoof: Uint8Array | null = null
/** blob 地址要在换流 / 关闭时释放 */
let objectUrl = ''
/** 流已读完，队列清空后要 endOfStream */
let streamDone = false
/** SourceBuffer 连续拒绝片段的次数，连续失败才判定不可解码 */
let appendFailures = 0
/** 首个片段写入后补齐定位（MSE 起流时 currentTime 还没有可跳区间） */
let needsInitialSeek = false

const showToast = (text: string): void => {
    toast.value = text
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.value = ''), 1600)
}

/** 有操作就把控制条唤醒，播放中且鼠标停下后再自动隐藏 */
const wake = (): void => {
    idle.value = false
    if (idleTimer) clearTimeout(idleTimer)
    if (!playing.value) return
    idleTimer = setTimeout(() => {
        // 任何面板开着都不收控制条：否则刚点开的画质菜单 / 信息面板会 2.6 秒后自己消失
        const panelOpen = rateMenuOpen.value || audioMenuOpen.value || subtitleMenuOpen.value || qualityMenuOpen.value || statsOpen.value
        if (!panelOpen) idle.value = true
    }, IDLE_DELAY)
}

const togglePlay = (): void => {
    const video = videoRef.value
    if (!video || !ready.value) return
    if (video.paused) void video.play().catch(() => showToast('浏览器拦截了自动播放，请再点一次'))
    else video.pause()
}

/* ---------- 字节处理 ---------- */

const readU32 = (bytes: Uint8Array, offset: number): number => ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0

const readType = (bytes: Uint8Array, offset: number): string => String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])

const concatBytes = (a: Uint8Array, b: Uint8Array): Uint8Array => {
    const out = new Uint8Array(a.length + b.length)
    out.set(a, 0)
    out.set(b, a.length)
    return out
}

const concatAll = (chunks: Uint8Array[]): Uint8Array => chunks.reduce((acc, chunk) => concatBytes(acc, chunk), new Uint8Array(0))

/** ffmpeg 有时不写 ftyp，MSE 需要一个毛片头，这里补一个标准 isom 头 */
const buildFtyp = (): Uint8Array => {
    const brands = ['isom', 'iso2', 'avc1', 'mp41']
    const bytes = new Uint8Array(16 + brands.length * 4)
    const view = new DataView(bytes.buffer)
    view.setUint32(0, bytes.length)
    bytes.set(new TextEncoder().encode('ftyp'), 4)
    bytes.set(new TextEncoder().encode('isom'), 8)
    view.setUint32(12, 0x200)
    brands.forEach((brand, index) => bytes.set(new TextEncoder().encode(brand.padEnd(4, ' ')), 16 + index * 4))
    return bytes
}

/** 从 avcC 里读 profile / level，拼出 SourceBuffer 需要的 codec 串 */
const parseCodec = (init: Uint8Array): string => {
    const hasAudio = init.some((_, index) => index < init.length - 4 && init[index] === 0x6d && init[index + 1] === 0x70 && init[index + 2] === 0x34 && init[index + 3] === 0x61)
    let video = 'avc1.4d401f'
    for (let i = 0; i < init.length - 8; i++) {
        // 'avcC' 之后依次是 configurationVersion、profile、compatibility、level
        if (init[i] === 0x61 && init[i + 1] === 0x76 && init[i + 2] === 0x63 && init[i + 3] === 0x43) {
            const hex = (value: number): string => value.toString(16).padStart(2, '0')
            video = `avc1.${hex(init[i + 5])}${hex(init[i + 6])}${hex(init[i + 7])}`
            break
        }
    }
    return hasAudio ? `${video},mp4a.40.2` : video
}

/** 依次把队列里的片段写进 SourceBuffer；updating 时不并发调用 */
const flushQueue = (): void => {
    const buffer = sourceBuffer
    if (!buffer || buffer.updating) return
    const chunk = appendQueue.shift()
    if (chunk) {
        try {
            buffer.appendBuffer(chunk as unknown as BufferSource)
            appendFailures = 0
            return
        } catch (err) {
            /*
             * 起流阶段偶尔会有一两个片段不能被 SourceBuffer 接受（关键帧 / 时间戳未对齐），
             * 丢掉这一段即可：后续关键帧会重新对齐，画面自己就恢复了。
             * 这里只记账，不弹错误——真正的失败由 video 的 error 事件 + readyState 判断。
             */
            appendFailures += 1
            console.warn('[player] 丢弃无法解码的片段', (err as Error)?.name, 'size=', chunk.length, 'count=', appendFailures)
            return
        }
    }
    // 队列空了：流也结束就收尾，否则等下一段
    if (streamDone && mediaSource && mediaSource.readyState === 'open') {
        try {
            mediaSource.endOfStream()
        } catch {
            // 已经结束
        }
    }
}

const enqueue = (chunk: Uint8Array): void => {
    appendQueue.push(chunk)
    flushQueue()
}

/** 初始化 SourceBuffer：mime 由首段 moov 里的编码决定 */
const setupSourceBuffer = (initBoxes: Uint8Array[], epoch: number): void => {
    if (epoch !== streamEpoch) return
    const video = videoRef.value
    if (!video || !mediaSource) return

    const hasFtyp = initBoxes.some((box) => readType(box, 4) === 'ftyp')
    const init = hasFtyp ? concatAll(initBoxes) : concatBytes(buildFtyp(), concatAll(initBoxes))
    const mime = `video/mp4; codecs="${parseCodec(init)}"`

    if (typeof MediaSource === 'undefined' || !MediaSource.isTypeSupported(mime)) {
        // 极少数环境不支持 MSE：退回渐进播放（能不能播看浏览器）
        loadError.value = `当前浏览器不支持该编码（${mime}）`
        return
    }

    try {
        sourceBuffer = mediaSource.addSourceBuffer(mime)
        sourceBuffer.mode = 'segments'
        // 让片段的时间戳落在真实时间轴上，currentTime 直接就是「第几秒」
        sourceBuffer.timestampOffset = startOffset.value
        if (duration.value) mediaSource.duration = duration.value
        sourceBuffer.addEventListener('updateend', onUpdateEnd)
        needsInitialSeek = true
        enqueue(init)
    } catch {
        loadError.value = '初始化转码播放失败，请切换原画'
    }
}

const onUpdateEnd = (): void => {
    const video = videoRef.value
    if (needsInitialSeek && sourceBuffer && video) {
        // 有第一段可跳区间后再定位，否则 currentTime 会被弹回 0
        const target = Math.max(startOffset.value, 0)
        if (sourceBuffer.buffered.length) {
            video.currentTime = Math.max(target, sourceBuffer.buffered.start(0))
            needsInitialSeek = false
        }
    }
    flushQueue()
}

/** 从转码接口拉流并按 MP4 box 切分，喂给 MSE */
const pumpStream = async (url: string, epoch: number): Promise<void> => {
    const controller = new AbortController()
    abortFetch = controller
    let buffer: Uint8Array = new Uint8Array(0)
    let initialized = false
    let initBoxes: Uint8Array[] = []

    try {
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok || !response.body) {
            // 服务端失败时带的是人能看懂的原因（ffmpeg 起不来 / 并发已满），优先用它
            let detail = ''
            try {
                const data = (await response.json()) as { msg?: string }
                detail = data?.msg || ''
            } catch {
                detail = ''
            }
            throw new Error(detail || `转码请求失败（${response.status}）`)
        }
        const reader = response.body.getReader()

        while (true) {
            if (epoch !== streamEpoch) return
            const { done, value } = await reader.read()
            if (done) break
            if (value) {
                buffer = concatBytes(buffer, value)
                receivedBytes += value.length
            }

            while (buffer.length >= 8) {
                let size = readU32(buffer, 0)
                const type = readType(buffer, 4)
                let header = 8
                if (size === 1 && buffer.length >= 16) {
                    // 64 位长度：MSE 用不上这么大的片段，但仍然要正确跳过
                    size = Number(new DataView(buffer.buffer, buffer.byteOffset + 8, 8).getBigUint64(0))
                    header = 16
                }
                if (size < header || buffer.length < size) break

                const box = buffer.slice(0, size)
                buffer = buffer.slice(size)

                if (!initialized) {
                    initBoxes.push(box)
                    if (type === 'moov') {
                        initialized = true
                        setupSourceBuffer(initBoxes, epoch)
                        initBoxes = []
                    }
                    continue
                }
                if (type === 'moof') {
                    pendingMoof = box
                } else if (type === 'mdat' && pendingMoof) {
                    const fragment = concatBytes(pendingMoof, box)
                    pendingMoof = null
                    enqueue(fragment)
                }
            }

            // 背压：片段堆太多就歇一会，等 MSE 消化
            while (appendQueue.length > MSE_QUEUE_LIMIT && epoch === streamEpoch) {
                await new Promise((resolve) => setTimeout(resolve, 80))
            }
        }

        if (epoch !== streamEpoch) return
        streamDone = true
        flushQueue()
    } catch (err) {
        if (epoch !== streamEpoch) return
        if ((err as Error)?.name === 'AbortError') return
        loadError.value = err instanceof Error ? err.message : '转码流中断'
    }
}

/** 停掉当前转码流并释放 MSE / blob */
const stopTranscode = (): void => {
    abortFetch?.abort()
    abortFetch = null
    appendQueue = []
    pendingMoof = null
    streamDone = false
    needsInitialSeek = false
    if (sourceBuffer) {
        try {
            sourceBuffer.removeEventListener('updateend', onUpdateEnd)
        } catch {
            // ignore
        }
    }
    sourceBuffer = null
    try {
        if (mediaSource && mediaSource.readyState === 'open') mediaSource.endOfStream()
    } catch {
        // ignore
    }
    mediaSource = null
    if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
        objectUrl = ''
    }
}

/** 起一路转码流（MSE） */
const startTranscode = (): void => {
    const video = videoRef.value
    if (!video) return
    streamEpoch += 1
    const epoch = streamEpoch
    stopTranscode()
    appendFailures = 0
    ready.value = false
    buffering.value = true
    loadError.value = ''

    if (typeof MediaSource === 'undefined') {
        loadError.value = '当前浏览器不支持实时转码播放'
        return
    }
    mediaSource = new MediaSource()
    objectUrl = URL.createObjectURL(mediaSource)
    videoSrc.value = objectUrl
    mediaSource.addEventListener('sourceopen', () => void pumpStream(transcodeUrl.value, epoch), { once: true })
}

/** 直连播放：换地址由浏览器自己重新请求（转码则重建 MSE） */
const startPlayback = (): void => {
    const id = movie.value?.id
    if (!id) return
    if (transcoding.value) {
        startTranscode()
        return
    }
    streamEpoch += 1
    stopTranscode()
    ready.value = false
    buffering.value = true
    loadError.value = ''
    videoSrc.value = `/api/movie/stream?key=${encodeURIComponent(id)}&part=${partIndex.value}&r=${streamEpoch}`
}

/** 定位到绝对时间 */
const seekTo = (target: number): void => {
    const total = duration.value
    const clamped = Math.min(Math.max(0, target), total > 0 ? total - 1 : target)
    seekPreview.value = null
    if (transcoding.value) {
        startOffset.value = Math.floor(clamped)
        currentTime.value = startOffset.value
        // 换一版时间戳，重新拉流；MSE 会从新的起点重新缓冲
        startTranscode()
        return
    }
    const video = videoRef.value
    if (!video) return
    video.currentTime = clamped
    currentTime.value = clamped
}

const seekBy = (delta: number): void => {
    if (!duration.value) return
    seekTo(absoluteTime.value + delta)
    wake()
}

/** 指针位置换算成绝对秒 */
const pointerTime = (event: PointerEvent): number => {
    const track = trackRef.value
    if (!track || !duration.value) return 0
    const rect = track.getBoundingClientRect()
    const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1)
    return ratio * duration.value
}

const onSeekMove = (event: PointerEvent): void => {
    if (!dragging) return
    const target = pointerTime(event)
    if (transcoding.value) {
        seekPreview.value = target
        return
    }
    const video = videoRef.value
    if (video) video.currentTime = target
    currentTime.value = target
}

const stopSeek = (): void => {
    dragging = false
    window.removeEventListener('pointermove', onSeekMove)
    window.removeEventListener('pointerup', stopSeek)
    if (seekPreview.value !== null) {
        const target = seekPreview.value
        seekTo(target)
    }
}

const startSeek = (event: PointerEvent): void => {
    if (!duration.value) return
    dragging = true
    const target = pointerTime(event)
    if (transcoding.value) seekPreview.value = target
    else seekTo(target)
    window.addEventListener('pointermove', onSeekMove)
    window.addEventListener('pointerup', stopSeek)
    wake()
}

const onVolumeInput = (): void => {
    const video = videoRef.value
    if (!video) return
    video.volume = volume.value
    video.muted = volume.value === 0
    muted.value = video.muted
    localStorage.setItem('vt-play-volume', String(volume.value))
}

const toggleMute = (): void => {
    const video = videoRef.value
    if (!video) return
    video.muted = !video.muted
    muted.value = video.muted
    if (!video.muted && video.volume === 0) {
        video.volume = 0.6
        volume.value = 0.6
    }
}

const setRate = (value: number): void => {
    const video = videoRef.value
    rate.value = value
    if (video) video.playbackRate = value
    localStorage.setItem('vt-play-rate', String(value))
    rateMenuOpen.value = false
    showToast(value === 1 ? '正常速度' : `${value} 倍速`)
    wake()
}

const stepRate = (direction: 1 | -1): void => {
    const current = RATE_OPTIONS.indexOf(rate.value as (typeof RATE_OPTIONS)[number])
    const next = Math.min(Math.max(current + direction, 0), RATE_OPTIONS.length - 1)
    if (next !== current) setRate(RATE_OPTIONS[next])
}

/** 手机全屏时锁横屏：先在普通全屏里尝试 orientation.lock，失败也不影响播放 */
const lockLandscape = async (): Promise<void> => {
    const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
    if (!orientation?.lock) return
    try {
        await orientation.lock('landscape')
    } catch {
        // iOS Safari / 部分安卓不支持锁方向，交给用户手动旋转
    }
}

const toggleFullscreen = async (): Promise<void> => {
    const root = rootRef.value
    if (!root) return
    try {
        if (document.fullscreenElement) {
            // 退出全屏时顺带解除方向锁，避免影响其他页面
            screen.orientation?.unlock?.()
            await document.exitFullscreen()
        } else {
            await root.requestFullscreen()
            void lockLandscape()
        }
    } catch {
        showToast('当前环境不支持全屏')
    }
}

const onFullscreenChange = (): void => {
    isFullscreen.value = Boolean(document.fullscreenElement)
}

/** 从当前位置重新起流：切方式 / 切分辨率 / 切质量都走这条路 */
const restartStreamAt = (): void => {
    const absolute = absoluteTime.value
    startOffset.value = Math.floor(Math.max(0, absolute))
    currentTime.value = startOffset.value
    pendingSeek.value = null
    startPlayback()
}

/** 打开画质菜单：同一时间只留一个面板 */
const openQualityMenu = (): void => {
    qualityMenuOpen.value = !qualityMenuOpen.value
    // 四个面板停在同一块位置，同一时间只留一个，否则后开的那个会把点击区域盖住
    rateMenuOpen.value = false
    audioMenuOpen.value = false
    subtitleMenuOpen.value = false
    if (qualityMenuOpen.value) statsOpen.value = false
    wake()
}

/** 记住用户的选择，下次打开同一台设备还按这套 */
const persistQuality = (): void => {
    try {
        localStorage.setItem('vt-tc-height', String(transcodeHeight.value))
        localStorage.setItem('vt-tc-quality', transcodeQuality.value)
    } catch {
        // 隐私模式下写不了，忽略
    }
}

/** 切换播放方式：原画 / 重封装 / 转码，都从当前位置续上 */
const setRoute = (route: 'direct' | 'remux' | 'transcode'): void => {
    if (route !== 'direct' && !canTranscode.value) {
        showToast(meta.value?.transcode.available ? '「转码播放」没打开：控制台 → 播放' : '服务端未安装 ffmpeg，无法转码')
        return
    }
    qualityMenuOpen.value = false
    if (route === 'direct') {
        // 切回原画：直接读文件，按当前时间续上
        const absolute = absoluteTime.value
        transcoding.value = false
        streamMode.value = 'direct'
        startOffset.value = 0
        currentTime.value = absolute
        pendingSeek.value = absolute
        startPlayback()
        showToast('已切换原画直连')
        wake()
        return
    }
    transcoding.value = true
    streamMode.value = route
    restartStreamAt()
    showToast(route === 'remux' ? '已切换快速重封装（视频不重编码）' : `已切换实时转码（${heightLabel.value} · 质量${qualityLabel.value}）`)
    wake()
}

/**
 * 选择输出分辨率。
 * 原画状态下选分辨率，等于「换成转码，并用这个高度」——比先切转码再改高度少一步。
 */
const setHeight = (height: number): void => {
    transcodeHeight.value = height
    persistQuality()
    if (!transcoding.value || streamMode.value !== 'transcode') {
        if (!canTranscode.value) {
            showToast(meta.value?.transcode.available ? '「转码播放」没打开：控制台 → 播放' : '服务端未安装 ffmpeg，无法转码')
            return
        }
        setRoute('transcode')
        showToast(`转码输出 ${height === 0 ? '原尺寸' : `${height}p`}`)
        return
    }
    restartStreamAt()
    showToast(`转码输出 ${height === 0 ? '原尺寸' : `${height}p`}`)
    wake()
}

/** 选择质量档：只影响重新编码，重封装 / 原画下不生效 */
const setQuality = (quality: TranscodeQuality): void => {
    transcodeQuality.value = quality
    persistQuality()
    if (transcoding.value && streamMode.value === 'transcode') {
        restartStreamAt()
        showToast(`已切换质量：${qualityLabel.value}`)
        wake()
        return
    }
    showToast(`质量档已设为「${qualityLabel.value}」，转到转码时生效`)
}

/** 切换音轨：服务端按序号重新封流，保持当前位置 */
const selectAudio = (ordinal: number): void => {
    audioMenuOpen.value = false
    if (ordinal === audioOrdinal.value && transcoding.value) return
    audioOrdinal.value = ordinal
    const absolute = absoluteTime.value
    transcoding.value = true
    // 只换音轨时视频仍可 copy，除非视频编码本身解不了
    streamMode.value = currentPart.value?.mode === 'transcode' ? 'transcode' : 'remux'
    startOffset.value = Math.floor(Math.max(0, absolute))
    currentTime.value = startOffset.value
    startPlayback()
    showToast(`已切换音轨：${currentAudio.value?.title || currentAudio.value?.language || `轨道 ${ordinal + 1}`}`)
    wake()
}

/** 把选中的字幕挂到 video 元素上：先清掉旧 track，再按需追加 */
const syncSubtitleTrack = (): void => {
    const video = videoRef.value
    const id = movie.value?.id
    if (!video || !id) return
    for (const old of Array.from(video.querySelectorAll('track'))) old.remove()

    const track = activeSubtitle.value
    if (!track) return
    const url = `/api/movie/subtitle?key=${encodeURIComponent(id)}&part=${partIndex.value}&track=${encodeURIComponent(track.id)}`
    const element = document.createElement('track')
    element.kind = 'subtitles'
    element.label = track.label
    element.srclang = track.language || 'zh'
    element.src = url
    element.default = true
    element.addEventListener('load', () => {
        for (const textTrack of Array.from(video.textTracks)) textTrack.mode = textTrack === element.track ? 'showing' : 'disabled'
    })
    video.appendChild(element)
}

/** 选择 / 关闭字幕 */
const selectSubtitle = (track: PlaySubtitleTrack | null): void => {
    subtitleMenuOpen.value = false
    subtitleId.value = track?.id || ''
    syncSubtitleTrack()
    showToast(track ? `字幕：${track.label}` : '已关闭字幕')
    wake()
}

/** 读本地进度；超出片头/片尾的忽略 */
const readSavedPosition = (): number => {
    const saved = Number(localStorage.getItem(positionKey.value)) || 0
    if (!Number.isFinite(saved)) return 0
    return saved > RESUME_MIN && saved < duration.value - RESUME_TAIL ? saved : 0
}

/** 元数据就绪：恢复音量 / 倍速，处理续播，开始播放 */
const onLoadedMetadata = (): void => {
    const video = videoRef.value
    if (!video) return
    ready.value = true
    if (!transcoding.value && Number.isFinite(video.duration) && video.duration > 0) fallbackDuration.value = video.duration
    video.playbackRate = rate.value
    video.volume = volume.value
    buffering.value = false
    // 换流后重新挂字幕（video 元素复用，旧 track 要清掉）
    if (subtitleId.value) syncSubtitleTrack()

    // 直连模式可以直接跳；MSE 等首个片段写入后再定位（见 onUpdateEnd）
    if (!transcoding.value) {
        if (pendingSeek.value !== null) {
            video.currentTime = pendingSeek.value
            currentTime.value = pendingSeek.value
            pendingSeek.value = null
            void video.play().catch(() => {})
            wake()
            return
        }
        const saved = readSavedPosition()
        if (saved > 0) {
            video.currentTime = saved
            currentTime.value = saved
            showToast(`已续播 ${formatTime(saved)}`)
        } else {
            currentTime.value = video.currentTime
        }
    }
    void video.play().catch(() => {
        // 自动播放被拦截时停在暂停态，等用户点中间的大播放键
    })
    wake()
}

/** 播放失败：能转码就自动切过去，否则给出明确原因 */
const onVideoError = (): void => {
    if (!visible.value) return
    const video = videoRef.value
    if (!video) return
    if (!transcoding.value && canTranscode.value) {
        const route = routeFor(currentPart.value)
        transcoding.value = true
        streamMode.value = route === 'direct' || route === 'blocked' ? 'remux' : route
        startOffset.value = Math.floor(Math.max(0, absoluteTime.value))
        startTranscode()
        showToast('浏览器无法解码该格式，已自动切换实时转码')
        return
    }
    /*
     * MSE 起流瞬间 video 常会报一次 MEDIA_ERR_SRC_NOT_SUPPORTED（首个片段还没 append），
     * 只要随后能出画面就不能把错误盖上去。给 2 秒恢复窗口，仍然没数据才认为是真失败。
     */
    const code = video.error?.code
    window.setTimeout(() => {
        const current = videoRef.value
        if (!current || !visible.value) return
        if (current.readyState >= 2 && !current.error) return
        if (transcoding.value) {
            // 拉流层已经给出更具体的原因（服务端启动失败 / 并发已满）时不要盖掉它
            if (!loadError.value) loadError.value = code === 4 ? '转码流无法解码，可能是文件损坏' : '转码播放中断，请重试'
            return
        }
        // 直连失败且转码不可用：直接说清是格式问题还是开关没开
        loadError.value = canTranscode.value ? '视频加载失败，可能是文件缺失' : `${blockedReason(currentPart.value)}（也可能是文件缺失）`
    }, 2000)
}

const onTimeUpdate = (): void => {
    const video = videoRef.value
    if (!video) return
    currentTime.value = video.currentTime
    const now = Date.now()
    // 每 3 秒落一次进度，避免高频写 localStorage
    if (now - lastSavedAt > 3000 && positionKey.value) {
        lastSavedAt = now
        localStorage.setItem(positionKey.value, String(Math.round(video.currentTime)))
    }
    // 服务端每 5 秒同步一次，换设备才能接上
    if (now - lastReportedAt > 5000) {
        lastReportedAt = now
        reportProgress()
    }
}

/** 上报播放进度到服务端；played=true 表示看完（位置清零，只保留已看标记） */
const reportProgress = (played = false): void => {
    const id = movie.value?.id
    if (!id) return
    const video = videoRef.value
    const position = played ? 0 : Math.round(video ? video.currentTime : currentTime.value)
    const total = Math.round(duration.value || 0)
    void $fetch('/api/movie/position', {
        method: 'POST',
        body: { key: id, part: partIndex.value, position, duration: total, played }
    } as FetchOptions).catch(() => {
        // 进度上报失败不影响播放
    })
}

const onProgress = (): void => {
    const video = videoRef.value
    if (!video || !video.buffered.length) return
    buffered.value = video.buffered.end(video.buffered.length - 1)
}

const onPlay = (): void => {
    playing.value = true
    wake()
}

/**
 * 真正出画面：清掉启动阶段的错误提示。
 * MSE 起流时 video 会短暂报 MEDIA_ERR_SRC_NOT_SUPPORTED（首个片段还没 append），
 * 只要随后能正常播放，这条错误就是误报，不能一直盖在画面上。
 */
const onPlaying = (): void => {
    buffering.value = false
    appendFailures = 0
    if (loadError.value) loadError.value = ''
}

const onPause = (): void => {
    playing.value = false
    idle.value = false
    if (idleTimer) clearTimeout(idleTimer)
    reportProgress()
}

/** 一集播完：有下一集就直接接上，否则停在最后一帧 */
const onEnded = (): void => {
    playing.value = false
    if (partIndex.value < parts.value.length - 1) {
        reportProgress(true)
        switchPart(partIndex.value + 1)
        return
    }
    reportProgress(true)
    if (positionKey.value) localStorage.removeItem(positionKey.value)
}

/** 切换分集：重新起流，进度各记各的 */
const switchPart = (index: number): void => {
    if (index === partIndex.value) return
    // 换集前把当前集进度写回服务端
    reportProgress()
    partIndex.value = index
    startOffset.value = 0
    currentTime.value = 0
    seekPreview.value = null
    const part = parts.value[index]
    // 每集音轨不同，切集回到默认音轨；字幕保留用户选择（id 不匹配时自动失效）
    audioOrdinal.value = part?.audioTracks?.find((track) => track.default)?.ordinal ?? part?.audioTracks?.[0]?.ordinal ?? 0
    // 该集浏览器放不了时，即使当前是原画也要转码；能只换封装就不重编码
    if (part) {
        const route = routeFor(part)
        if (route === 'blocked') showToast(blockedReason(part))
        else if (route !== 'direct') {
            transcoding.value = true
            streamMode.value = route
        }
    }
    startPlayback()
}

/** 读取播放信息：分集、时长、编码与转码能力，并决定初始模式 */
const loadPlayInfo = async (): Promise<void> => {
    const id = movie.value?.id
    if (!id) {
        loadError.value = '影片信息不完整'
        return
    }
    loading.value = true
    loadError.value = ''
    ready.value = false
    partIndex.value = 0
    startOffset.value = 0
    currentTime.value = 0
    seekPreview.value = null
    pendingSeek.value = null
    fallbackDuration.value = 0

    const res = await httpGet<PlayMeta>(`/api/movie/play?key=${encodeURIComponent(id)}`)
    loading.value = false
    if (res.error || !res.parts?.length) {
        loadError.value = res.msg || '找不到可播放的视频文件'
        return
    }
    meta.value = { duration: res.duration, parts: res.parts, transcode: res.transcode }

    // 画质选择：本地记住过就用本地的，否则跟系统设置
    try {
        const savedHeight = Number(localStorage.getItem('vt-tc-height'))
        const savedQuality = localStorage.getItem('vt-tc-quality')
        transcodeHeight.value = HEIGHT_OPTIONS.some((option) => option.value === savedHeight) ? savedHeight : Number(res.transcode.maxHeight) || 0
        transcodeQuality.value = QUALITY_OPTIONS.some((option) => option.value === savedQuality) ? (savedQuality as TranscodeQuality) : res.transcode.quality
    } catch {
        transcodeHeight.value = Number(res.transcode.maxHeight) || 0
        transcodeQuality.value = res.transcode.quality
    }

    // 服务端进度优先：换设备时本地没有记录，取两者中更靠后的位置
    try {
        const remote = await httpGet<{ state: { position: number; played: boolean } | null }>('/api/movie/position', { key: id, part: 0 })
        const remotePosition = remote.state && !remote.state.played ? Number(remote.state.position) || 0 : 0
        const localPosition = Number(localStorage.getItem(positionKey.value)) || 0
        if (remotePosition > localPosition && positionKey.value) {
            localStorage.setItem(positionKey.value, String(Math.round(remotePosition)))
        }
    } catch {
        // 服务端不可用时继续用本地进度
    }
    lastReportedAt = Date.now()

    // 原画放不了就走 remux / 转码；能放时看全局开关
    /*
     * 播放路线：先看浏览器能不能直接解，能就原画直连（最省资源）。
     * 解不了才考虑转码：系统开了「转码播放」才转，没开就直接给出原因，
     * 不偷偷吃掉 CPU，也不让用户对着黑屏猜。
     */
    const first = res.parts[0]
    const firstRoute = routeFor(first)
    if (firstRoute === 'direct') {
        transcoding.value = false
        streamMode.value = 'direct'
    } else if (firstRoute === 'blocked') {
        loadError.value = blockedReason(first)
        return
    } else {
        transcoding.value = true
        streamMode.value = firstRoute
    }

    // 默认音轨：容器标记的 default 优先，否则第一条
    audioOrdinal.value = first.audioTracks?.find((track) => track.default)?.ordinal ?? first.audioTracks?.[0]?.ordinal ?? 0
    subtitleId.value = ''
    audioMenuOpen.value = false
    subtitleMenuOpen.value = false

    // 转码流从指定位置起，续播直接作为起点
    if (transcoding.value) {
        const saved = Number(localStorage.getItem(positionKey.value)) || 0
        if (saved > RESUME_MIN && saved < (first.duration || res.duration) - RESUME_TAIL) {
            startOffset.value = Math.floor(saved)
            currentTime.value = startOffset.value
            showToast(`已续播 ${formatTime(startOffset.value)}`)
        }
    }
    startPlayback()
}

const close = (): void => {
    statsOpen.value = false
    qualityMenuOpen.value = false
    const video = videoRef.value
    if (video) {
        if (positionKey.value) localStorage.setItem(positionKey.value, String(Math.round(video.currentTime)))
        reportProgress()
        video.pause()
        // 清空 src，停掉缓冲；MSE 与 blob 一并释放
        video.removeAttribute('src')
        video.load()
    }
    streamEpoch += 1
    stopTranscode()
    videoSrc.value = ''
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    rateMenuOpen.value = false
    audioMenuOpen.value = false
    subtitleMenuOpen.value = false
    subtitleId.value = ''
    toast.value = ''
    ready.value = false
    playing.value = false
    visible.value = false
}

/** 快捷键：只在自己可见时接管，避免影响页面其他区域 */
const HANDLED_KEYS = new Set([' ', 'k', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'm', 'f', '[', ']', 'i', 'Escape'])

const onKeydown = (event: KeyboardEvent): void => {
    if (!visible.value) return
    const tag = (event.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    if (!HANDLED_KEYS.has(event.key)) return
    /*
     * 播放器盖在影片详情弹窗之上，按键必须先被这里吃掉：
     * TDesign 弹窗的 Esc 处理挂在 document 上，不拦住的话按 Esc 会先把下面的详情弹窗关掉。
     */
    event.stopPropagation()

    switch (event.key) {
        case ' ':
        case 'k':
            event.preventDefault()
            togglePlay()
            break
        case 'ArrowLeft':
            event.preventDefault()
            seekBy(-10)
            break
        case 'ArrowRight':
            event.preventDefault()
            seekBy(10)
            break
        case 'ArrowUp':
            event.preventDefault()
            volume.value = Math.min(1, volume.value + 0.1)
            onVolumeInput()
            showToast(`音量 ${Math.round(volume.value * 100)}%`)
            break
        case 'ArrowDown':
            event.preventDefault()
            volume.value = Math.max(0, volume.value - 0.1)
            onVolumeInput()
            showToast(`音量 ${Math.round(volume.value * 100)}%`)
            break
        case 'm':
            toggleMute()
            break
        case 'f':
            void toggleFullscreen()
            break
        case 'i':
            toggleStats()
            break
        case '[':
            stepRate(-1)
            break
        case ']':
            stepRate(1)
            break
        case 'Escape':
            // 全屏时先退出全屏，再按一次才关播放器
            if (!document.fullscreenElement) close()
            break
        default:
            break
    }
    wake()
}

watch(
    () => visible.value,
    async (open) => {
        if (!open) return
        rateMenuOpen.value = false
        toast.value = ''
        loadError.value = ''
        buffered.value = 0
        await loadPlayInfo()
        wake()
    },
    { immediate: true }
)

// 换片时（播放器已开着）重新取分集信息
watch(
    () => movie.value?.id,
    () => {
        if (!visible.value) return
        void loadPlayInfo()
    }
)

onMounted(() => {
    document.addEventListener('fullscreenchange', onFullscreenChange)
    // 捕获阶段注册：先于 TDesign 弹窗在 document 上的 Esc 处理拿到按键
    window.addEventListener('keydown', onKeydown, true)
    const savedRate = Number(localStorage.getItem('vt-play-rate'))
    if (RATE_OPTIONS.includes(savedRate as (typeof RATE_OPTIONS)[number])) rate.value = savedRate
    const savedVolume = Number(localStorage.getItem('vt-play-volume'))
    if (Number.isFinite(savedVolume) && savedVolume >= 0 && savedVolume <= 1) volume.value = savedVolume
})

onBeforeUnmount(() => {
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    window.removeEventListener('keydown', onKeydown, true)
    window.removeEventListener('pointermove', onSeekMove)
    window.removeEventListener('pointerup', stopSeek)
    streamEpoch += 1
    stopTranscode()
    if (idleTimer) clearTimeout(idleTimer)
    if (toastTimer) clearTimeout(toastTimer)
})
</script>

<style scoped>
.player {
    /* 播放器永远压在黑色浮层上，金色用固定亮值：主题里的 gold-soft 在深色下太暗 */
    --player-gold: #e8bd7c;
    position: fixed;
    /* 高于 TDesign 弹窗（5000 起），才能从影片详情里直接压上去播放 */
    z-index: 9500;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: radial-gradient(circle at 50% 42%, #10181c 0%, #050809 62%, #010203 100%);
    color: #f4f5f2;
    transition: cursor 200ms ease;
}

.player.is-idle {
    cursor: none;
}

.player-video {
    display: block;
    width: 100%;
    height: 100%;
    background: #000;
    object-fit: contain;
}

/* 中间的大播放键 */
.player-center {
    position: absolute;
    display: grid;
    padding: 0;
    border: 0;
    background: transparent;
    color: rgb(255 255 255 / 88%);
    font-size: 74px;
    cursor: pointer;
    filter: drop-shadow(0 14px 30px rgb(0 0 0 / 55%));
    place-items: center;
    transition:
        transform 160ms ease,
        color 160ms ease;
}

.player-center:hover {
    color: var(--player-gold);
    transform: scale(1.06);
}

.player-layer {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 18px;
    border: 1px solid rgb(255 255 255 / 10%);
    border-radius: 12px;
    background: rgb(8 12 14 / 78%);
    color: rgb(255 255 255 / 82%);
    font-size: 13px;
    backdrop-filter: blur(8px);
}

.player-layer.is-buffer {
    padding: 10px 12px;
    border: 0;
    background: rgb(8 12 14 / 55%);
    font-size: 20px;
}

.player-layer.is-error {
    flex-direction: column;
    max-width: min(560px, 82vw);
    text-align: center;
}

.player-layer.is-error small {
    color: rgb(255 255 255 / 42%);
    font-family: var(--font-mono);
    font-size: 11px;
    word-break: break-all;
}

.player-error-link {
    display: inline-block;
    margin-top: 8px;
    padding: 6px 12px;
    border: 1px solid rgb(255 255 255 / 32%);
    border-radius: 999px;
    color: #fff;
    font-size: 12px;
    text-decoration: none;
}

.player-error-link:hover {
    border-color: rgb(255 255 255 / 65%);
    background: rgb(255 255 255 / 10%);
}

.spin {
    animation: spin 900ms linear infinite;
}

@keyframes spin {
    to {
        transform: rotate(360deg);
    }
}

/* ---------- 顶部信息条 ---------- */
.player-top {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    display: flex;
    align-items: center;
    gap: 16px;
    /* 右侧留出常驻关闭按钮的空间 */
    padding: 18px 64px 42px 22px;
    background: linear-gradient(180deg, rgb(3 6 8 / 82%), transparent);
    transition:
        opacity 220ms ease,
        transform 220ms ease;
}

.player-meta {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
}

.player-code {
    flex: 0 0 auto;
    color: var(--app-gold);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.03em;
}

.player-title {
    overflow: hidden;
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 600;
    text-shadow: 0 1px 8px rgb(0 0 0 / 65%);
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* 倍速状态胶囊：调过速度时一直挂在标题旁边 */
.player-rate-chip {
    flex: 0 0 auto;
    padding: 2px 8px;
    border: 1px solid var(--app-gold-line);
    border-radius: 999px;
    background: rgb(183 121 31 / 22%);
    color: var(--player-gold);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.02em;
}

/* 转码胶囊：和倍速胶囊同款但换成描边风格，避免两个金色块挤在一起 */
.player-mode-chip {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: baseline;
    gap: 3px;
    padding: 2px 8px;
    border: 1px solid rgb(255 255 255 / 26%);
    border-radius: 999px;
    background: rgb(8 12 14 / 45%);
    color: rgb(255 255 255 / 78%);
    font-size: 11px;
    letter-spacing: 0.02em;
    backdrop-filter: blur(6px);
}

.player-mode-chip .codec {
    margin-left: 3px;
    color: var(--player-gold);
    font-family: var(--font-mono);
    font-style: normal;
    font-size: 10px;
}

/* 关闭按钮：固定在播放器右上角，不随 .player-top 的 idle 淡出 */
.icon-btn.is-close {
    position: absolute;
    top: 18px;
    right: 22px;
    z-index: 3;
    border: 1px solid rgb(255 255 255 / 22%);
    background: rgb(8 12 14 / 55%);
    backdrop-filter: blur(8px);
}

.icon-btn.is-close:hover {
    border-color: rgb(255 255 255 / 55%);
    background: rgb(8 12 14 / 78%);
    transform: rotate(90deg);
}

.player-parts {
    display: flex;
    gap: 4px;
    margin-left: auto;
    padding: 3px;
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 999px;
    background: rgb(8 12 14 / 55%);
}

.player-parts button {
    padding: 4px 11px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: rgb(255 255 255 / 62%);
    font-size: 11px;
    cursor: pointer;
    transition:
        background 140ms ease,
        color 140ms ease;
}

.player-parts button:hover {
    color: #fff;
}

.player-parts button.is-active {
    background: var(--app-gold);
    color: #241505;
    font-weight: 600;
}

/* ---------- 底部控制条 ---------- */
.player-bottom {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    padding: 60px 22px 18px;
    background: linear-gradient(0deg, rgb(3 6 8 / 92%), rgb(3 6 8 / 52%) 45%, transparent);
    transition:
        opacity 220ms ease,
        transform 220ms ease;
}

.is-idle .player-top {
    opacity: 0;
    transform: translateY(-10px);
    pointer-events: none;
}

.is-idle .player-bottom {
    opacity: 0;
    transform: translateY(10px);
    pointer-events: none;
}

.player-track {
    position: relative;
    height: 14px;
    cursor: pointer;
    touch-action: none;
}

.player-track::before {
    position: absolute;
    inset: 5px 0;
    border-radius: 999px;
    background: rgb(255 255 255 / 16%);
    content: '';
}

.track-buffer,
.track-played {
    position: absolute;
    top: 5px;
    bottom: 5px;
    left: 0;
    border-radius: 999px;
    pointer-events: none;
}

.track-buffer {
    background: rgb(255 255 255 / 26%);
}

.track-played {
    background: var(--app-gold);
}

.track-knob {
    position: absolute;
    top: 50%;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 0 0 4px rgb(183 121 31 / 32%);
    pointer-events: none;
    transform: translate(-50%, -50%) scale(0.7);
    transition: transform 140ms ease;
}

.player-track:hover .track-knob {
    transform: translate(-50%, -50%) scale(1);
}

.player-controls {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
}

.icon-btn {
    display: grid;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: rgb(255 255 255 / 78%);
    font-size: 19px;
    cursor: pointer;
    place-items: center;
    transition:
        background 140ms ease,
        color 140ms ease,
        transform 180ms ease;
}

.icon-btn:hover {
    background: rgb(255 255 255 / 12%);
    color: #fff;
}

.icon-btn.is-main {
    width: 40px;
    height: 40px;
    font-size: 24px;
}
.player-time {
    flex: 0 0 auto;
    padding: 0 6px;
    color: rgb(255 255 255 / 78%);
    font-size: 12px;
    letter-spacing: 0.02em;
    white-space: nowrap;
}

.player-time i {
    padding: 0 2px;
    color: rgb(255 255 255 / 30%);
    font-style: normal;
}

.player-gap {
    flex: 1;
}

.player-volume {
    display: flex;
    align-items: center;
    gap: 4px;
}

.player-volume input[type='range'] {
    width: 76px;
    height: 4px;
    border-radius: 999px;
    background: rgb(255 255 255 / 22%);
    cursor: pointer;
    appearance: none;
}

.player-volume input[type='range']::-webkit-slider-thumb {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: #fff;
    appearance: none;
}

.player-rate {
    min-width: 58px;
    padding: 6px 10px;
    border: 1px solid rgb(255 255 255 / 16%);
    border-radius: 8px;
    background: rgb(255 255 255 / 6%);
    color: rgb(255 255 255 / 86%);
    font-family: var(--font-mono);
    font-size: 12px;
    cursor: pointer;
    transition:
        border-color 140ms ease,
        color 140ms ease;
}

.player-rate:hover {
    border-color: var(--app-gold-line);
    color: var(--player-gold);
}

/* 转码开关：关闭时是普通按钮，开启时整块变金色，一眼能看出没走原画 */
.player-mode {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 30px;
    padding: 0 10px;
    border: 1px solid rgb(255 255 255 / 16%);
    border-radius: 8px;
    background: rgb(255 255 255 / 6%);
    color: rgb(255 255 255 / 78%);
    font-size: 11px;
    cursor: pointer;
    transition:
        border-color 140ms ease,
        background 140ms ease,
        color 140ms ease;
}

.player-mode svg {
    font-size: 14px;
}

.player-mode:hover {
    border-color: var(--app-gold-line);
    color: #fff;
}

.player-mode.is-on {
    border-color: var(--app-gold);
    background: rgb(183 121 31 / 26%);
    color: var(--player-gold);
    font-weight: 600;
}

/* ---------- 倍速面板 ---------- */
.rate-menu {
    position: absolute;
    right: 22px;
    bottom: 74px;
    width: 224px;
    padding: 14px;
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 14px;
    background: rgb(10 15 18 / 94%);
    box-shadow: 0 26px 60px -24px rgb(0 0 0 / 85%);
    backdrop-filter: blur(16px);
}

.rate-title {
    display: block;
    margin-bottom: 9px;
    color: rgb(255 255 255 / 46%);
    font-size: 11px;
    letter-spacing: 0.1em;
}

.rate-list {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
}

.rate-list button {
    padding: 7px 0;
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 8px;
    background: rgb(255 255 255 / 4%);
    color: rgb(255 255 255 / 78%);
    font-family: var(--font-mono);
    font-size: 11px;
    cursor: pointer;
    transition:
        background 140ms ease,
        border-color 140ms ease,
        color 140ms ease;
}

.rate-list button:hover {
    border-color: var(--app-gold-line);
    color: #fff;
}

.rate-list button.is-active {
    border-color: var(--app-gold);
    background: var(--app-gold);
    color: #241505;
    font-weight: 700;
}

.rate-hint {
    margin: 10px 0 0;
    color: rgb(255 255 255 / 32%);
    font-size: 10px;
}

/* ---------- 音轨 / 字幕 ---------- */
.player-rate.is-track {
    max-width: 148px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: inherit;
}

.player-rate.is-on {
    border-color: var(--app-gold);
    color: var(--player-gold);
}

.rate-menu.is-tracks {
    width: 250px;
}

.track-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 260px;
    overflow-y: auto;
}

.track-list button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 8px;
    background: rgb(255 255 255 / 4%);
    color: rgb(255 255 255 / 82%);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
    transition:
        background 140ms ease,
        border-color 140ms ease;
}

.track-list button:hover {
    border-color: var(--app-gold-line);
    color: #fff;
}

.track-list button small {
    flex: 0 0 auto;
    color: rgb(255 255 255 / 45%);
    font-family: var(--font-mono);
    font-size: 10px;
}

.track-list button.is-active {
    border-color: var(--app-gold);
    background: var(--app-gold);
    color: #241505;
    font-weight: 600;
}

.track-list button.is-active small {
    color: rgb(36 21 5 / 62%);
}

/* ---------- 提示 ---------- */
/* 提示条放在控制条上方：中间留给大播放键，两者不打架 */
.player-toast {
    position: absolute;
    bottom: 96px;
    left: 50%;
    padding: 9px 16px;
    border-radius: 999px;
    background: rgb(8 12 14 / 82%);
    color: #fff;
    font-size: 13px;
    transform: translateX(-50%);
    backdrop-filter: blur(8px);
}

/* ---------- 画质菜单：方式 / 分辨率 / 质量档 ---------- */
.rate-menu.is-quality {
    width: 268px;
}

.rate-title.is-spaced {
    margin-top: 12px;
}

/* 「未生效」小注：原画 / 重封装时分辨率与质量只是记住了，没有真正作用 */
.rate-note {
    margin-left: 6px;
    padding: 0 5px;
    border: 1px dashed rgb(255 255 255 / 22%);
    border-radius: 6px;
    color: rgb(255 255 255 / 40%);
    font-size: 9px;
    letter-spacing: 0;
}

/* 未生效时选中项改成虚线框，一眼能区分「已选」和「正在用」 */
.rate-list.is-pending button.is-active {
    border-style: dashed;
    border-color: rgb(232 189 124 / 55%);
    background: rgb(255 255 255 / 5%);
    color: var(--player-gold);
    font-weight: 600;
}

.rate-list.is-three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
}

/* ---------- 播放信息面板 ---------- */
.icon-btn.is-on {
    border-color: var(--app-gold);
    color: var(--player-gold);
}

.stats-panel {
    position: absolute;
    right: 22px;
    bottom: 74px;
    width: 296px;
    padding: 14px 16px 12px;
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 14px;
    background: rgb(10 15 18 / 94%);
    box-shadow: 0 26px 60px -24px rgb(0 0 0 / 85%);
    backdrop-filter: blur(16px);
    font-size: 12px;
}

.stats-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
}

.stats-title {
    color: rgb(255 255 255 / 62%);
    font-size: 12px;
    letter-spacing: 0.1em;
}

.stats-close {
    display: grid;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: rgb(255 255 255 / 55%);
    cursor: pointer;
    place-items: center;
}

.stats-close:hover {
    background: rgb(255 255 255 / 10%);
    color: #fff;
}

.stats-group + .stats-group {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid rgb(255 255 255 / 8%);
}

.stats-label {
    display: block;
    margin-bottom: 6px;
    color: var(--player-gold);
    font-size: 11px;
    letter-spacing: 0.14em;
    opacity: 0.72;
}

.stats-grid {
    display: grid;
    grid-template-columns: 52px minmax(0, 1fr);
    gap: 5px 8px;
    margin: 0;
}

.stats-grid dt {
    color: rgb(255 255 255 / 38%);
}

.stats-grid dd {
    margin: 0;
    overflow: hidden;
    color: rgb(255 255 255 / 84%);
    font-family: var(--font-mono);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.stats-grid dd.is-gold {
    color: var(--player-gold);
}

.stats-foot {
    margin: 10px 0 0;
    color: rgb(255 255 255 / 30%);
    font-size: 10px;
}

.fade-enter-active,
.fade-leave-active {
    transition: opacity 200ms ease;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}

.pop-enter-active,
.pop-leave-active {
    transition:
        opacity 160ms ease,
        transform 160ms ease;
}

.pop-enter-from,
.pop-leave-to {
    opacity: 0;
    transform: translateY(8px) scale(0.97);
}

@media (max-width: 720px) {
    .player-top {
        /* 右侧留出关闭按钮的位置，标题不与之重叠 */
        padding: 14px 56px 34px 14px;
    }

    /* 关闭按钮跟随移动端尺寸，固定右上角 */
    .icon-btn.is-close {
        top: 14px;
        right: 14px;
    }

    .player-title {
        font-size: 13px;
    }

    .player-parts {
        order: 3;
        margin: 0;
    }

    .player-bottom {
        padding: 52px 14px 14px;
    }

    .player-volume input[type='range'] {
        display: none;
    }

    .player-time {
        padding: 0 3px;
        font-size: 11px;
    }

    /* 窄屏把按钮压缩一点，时间与倍速才不会被挤到第二行 */
    .player-controls {
        gap: 1px;
    }

    .icon-btn {
        width: 30px;
        height: 30px;
        font-size: 17px;
    }

    .icon-btn.is-main {
        width: 34px;
        height: 34px;
        font-size: 21px;
    }

    .player-rate {
        min-width: 48px;
        padding: 5px 7px;
        font-size: 11px;
    }

    /* 窄屏只留图标，文字藏起来给进度时间腾地方 */
    .player-mode {
        padding: 0 8px;
    }

    .player-mode span {
        display: none;
    }

    /* 窄屏胶囊只留分辨率，编码器名放 title 里 */
    .player-mode-chip .codec {
        display: none;
    }

    .player-toast {
        bottom: 84px;
        font-size: 12px;
    }

    .rate-menu {
        right: 14px;
        bottom: 66px;
        width: 200px;
    }

    /* 窄屏画质菜单比倍速菜单宽一点，四档分辨率才不挤 */
    .rate-menu.is-quality {
        width: 244px;
    }

    .stats-panel {
        right: 14px;
        bottom: 66px;
        width: min(296px, calc(100vw - 28px));
    }
}
</style>
