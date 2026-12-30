<!-- 首页：每日推荐轮播 + 继续观看 + 各媒体库随机推荐。 -->
<template>
    <div class="page-shell home-shell">
        <!-- 每日全站随机推荐：同一天同一批，第二天换 -->
        <section v-if="daily.length" class="hero" @mouseenter="paused = true" @mouseleave="paused = false">
            <div
                class="hero-track"
                :class="{ 'is-dragging': dragging }"
                :style="{ transform: `translateX(calc(-${active * 100}% + ${dragOffset}px))` }"
                @pointerdown="onDragStart"
            >
                <!-- 幻灯片本身不再整块可点：误触会直接跳走，入口收进标题与按钮 -->
                <article v-for="item in daily" :key="item.id" class="hero-slide">
                    <img v-if="heroUrl(item)" :src="heroUrl(item)" :alt="item.title || item.code" draggable="false" />
                    <span class="hero-veil" />
                    <div class="hero-copy">
                        <p class="hero-kicker">今日推荐 · 全站随机</p>
                        <p v-if="item.code" class="hero-code code-text">{{ item.code }}</p>
                        <NuxtLink :to="movieLink(item)" class="hero-title-link">
                            <h1 class="hero-title" :class="titleClass(item)">{{ item.title || item.fileName || '未命名影片' }}</h1>
                        </NuxtLink>
                        <p class="hero-meta">
                            <span v-if="yearOf(item)">{{ yearOf(item) }}</span>
                            <span v-if="item.runtime">{{ item.runtime }}</span>
                            <span v-if="item.genres?.length">{{ item.genres.slice(0, 3).join(' · ') }}</span>
                        </p>
                        <div class="hero-actions">
                            <TButton theme="primary" @click="playMovie(item)">
                                <template #icon><PlayCircleFilledIcon /></template>
                                播放
                            </TButton>
                            <TButton variant="outline" @click="goMovie(item)">详情</TButton>
                        </div>
                    </div>
                </article>
            </div>

            <button v-if="daily.length > 1" type="button" class="hero-arrow is-prev" aria-label="上一部" @click="step(-1)">
                <ChevronLeftIcon />
            </button>
            <button v-if="daily.length > 1" type="button" class="hero-arrow is-next" aria-label="下一部" @click="step(1)">
                <ChevronRightIcon />
            </button>

            <div class="hero-dots">
                <button
                    v-for="(item, index) in daily"
                    :key="item.id"
                    type="button"
                    :class="{ 'is-active': index === active }"
                    :aria-label="`第 ${index + 1} 部：${item.code || item.title}`"
                    @click="active = index"
                />
            </div>
            <span class="hero-count">{{ active + 1 }} / {{ daily.length }}</span>
        </section>

        <!-- 各媒体库随机推荐 -->
        <section v-for="section in sections" :key="section.library.id" class="home-block">
            <div class="block-head">
                <div>
                    <h2>
                        {{ section.library.name }}
                    </h2>
                    <p>随机推荐 · 共 {{ section.total }} 部</p>
                </div>
                <NuxtLink :to="`/library/${section.library.id}`" class="head-link">更多</NuxtLink>
            </div>

            <div class="home-grid" :class="`is-${section.library.displayMode || 'poster'}`">
                <MovieCard
                    v-for="item in section.items"
                    :key="item.id"
                    :item="item"
                    :layout="section.library.displayMode || 'poster'"
                    @open="goMovie"
                   
                />
            </div>
        </section>

        <section v-if="!sections.length && !daily.length" class="home-empty">
            <MovieClapperIcon class="empty-icon" />
            <strong>还没有影片</strong>
            <p>先到系统设置里添加媒体库目录，扫描一次就会出现在这里。</p>
            <div class="empty-actions">
                <TButton theme="primary" @click="go('/settings')">添加媒体库</TButton>
                <TButton variant="outline" @click="go('/organize')">扫描导入</TButton>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import MovieCard from '../components/library/MovieCard.vue'
import { ChevronLeftIcon, ChevronRightIcon, MovieClapperIcon, PlayCircleFilledIcon } from 'tdesign-icons-vue-next'

definePageMeta({
})
useHead({
    title: '首页'
})

interface HomeSection {
    library: { id: number; name: string; kind: string; displayMode: 'fanart' | 'poster' }
    items: MovieListItem[]
    total: number
}
interface HomePayload {
    daily: MovieListItem[]
    sections: HomeSection[]
    stats: { total: number; continueCount: number; libraryCount: number }
}

const go = (to: string): void => {
    void navigateTo(to)
}

/** 图片地址统一走 composable：没图的条目返回空串，不发明知道会 404 的请求 */
const fanartUrl = (item: MovieListItem, width: number): string => fanartImageUrl(item, width)
/** 轮播是大图：优先背景图，没有就用封面顶上（它比空白更像个入口） */
const heroUrl = (item: MovieListItem): string => fanartImageUrl(item, 1600) || posterImageUrl(item, 900)
const posterUrl = (item: MovieListItem, width: number): string => posterImageUrl(item, width)

/*
 * 长标题不能只靠 clamp 行数：番号片名经常 60 字往上，字号不减的话
 * 两行就能盖住整张背景图（手机上尤其明显）。按字数降一档字号。
 */
const titleText = (item: MovieListItem): string => item.title || item.fileName || ''
const titleClass = (item: MovieListItem): string => {
    const length = titleText(item).length
    if (length > 46) return 'is-xlong'
    if (length > 26) return 'is-long'
    return ''
}

const yearOf = (item: MovieListItem): string => {
    const match = /^(\d{4})/.exec(item.releaseDate || '')
    return match ? match[1] : ''
}

/**
 * 直接用 useFetch 的 data 派生视图：SSR payload 与客户端首帧同源，
 * 不会出现「服务端有列表、客户端空列表」的水合不一致。
 */
const { data, refresh } = await useFetch<HomePayload>('/api/home')

// 看完一部 / 新入库后，WS 会推列表版本号，这里刷新首页
const revision = useListRevision()
watch(revision, () => {
    void refresh()
})

const daily = computed<MovieListItem[]>(() => (data.value?.daily || []).map((item) => ({ ...item, fanartSrc: fanartUrl(item, 1600) })))
const sections = computed<HomeSection[]>(() =>
    (data.value?.sections || []).map((section) => ({
        ...section,
        items: section.items.map((item) => ({ ...item, posterSrc: posterUrl(item, 420), fanartSrc: fanartUrl(item, 720) }))
    }))
)

/* ---------- 轮播 ---------- */
const active = ref(0)
const paused = ref(false)
const dragging = ref(false)
const dragOffset = ref(0)
let carouselTimer: ReturnType<typeof setInterval> | null = null
let dragStartX = 0
let dragMoved = 0

const step = (delta: number): void => {
    const total = daily.value.length
    if (total < 2) return
    active.value = (active.value + delta + total) % total
}

/**
 * 鼠标也能「拖一下换一张」：横向位移超过 60px 才算滑动，
 * 小幅度抖动或单击都不会切走（之前整张图可点，误触就跳详情）。
 */
/*
 * 拖拽必须在 window 上收尾：指针移出轮播区就松手时，track 自己收不到 pointerup，
 * 会一直停在 dragging 状态。
 */
const onDragMove = (event: PointerEvent): void => {
    if (!dragging.value) return
    dragMoved = event.clientX - dragStartX
    // 首尾回弹：到头了只跟手 1/3，避免整块滑出边界
    const atEdge = (active.value === 0 && dragMoved > 0) || (active.value === daily.value.length - 1 && dragMoved < 0)
    dragOffset.value = atEdge ? dragMoved / 3 : dragMoved
}

const stopDragListeners = (): void => {
    window.removeEventListener('pointermove', onDragMove)
    window.removeEventListener('pointerup', onDragEnd)
    window.removeEventListener('pointercancel', onDragEnd)
}

const onDragEnd = (): void => {
    if (!dragging.value) return
    dragging.value = false
    paused.value = false
    if (dragMoved <= -60) step(1)
    else if (dragMoved >= 60) step(-1)
    dragOffset.value = 0
    dragMoved = 0
    stopDragListeners()
}

const onDragStart = (event: PointerEvent): void => {
    if (daily.value.length < 2) return
    dragging.value = true
    dragStartX = event.clientX
    dragMoved = 0
    paused.value = true
    window.addEventListener('pointermove', onDragMove)
    window.addEventListener('pointerup', onDragEnd)
    window.addEventListener('pointercancel', onDragEnd)
}

onMounted(() => {
    carouselTimer = setInterval(() => {
        if (paused.value || daily.value.length < 2) return
        active.value = (active.value + 1) % daily.value.length
    }, 7000)
})
onBeforeUnmount(() => {
    if (carouselTimer) clearInterval(carouselTimer)
    stopDragListeners()
})
watch(
    () => daily.value.length,
    (length) => {
        if (active.value >= length) active.value = 0
    }
)

const playMovie = (item: MovieListItem): void => {
    openPlayer({ ...item })
}
/** 卡片 / 轮播点进影片页 */
const goMovie = (item: MovieListItem): void => {
    void navigateTo(movieLink(item))
}
</script>

<style scoped lang="less">
/* ---------- 轮播 ---------- */
.hero {
    position: relative;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-xl);
    background: var(--app-surface-raised);
    box-shadow: var(--app-shadow-md);
}

.hero-track {
    display: flex;
    height: clamp(225px, 50vw, 730px);
    transition: transform 600ms cubic-bezier(0.22, 1, 0.36, 1);
}

.hero-track.is-dragging {
    transition: none;
    cursor: grabbing;
}

.hero-slide {
    position: relative;
    flex: 0 0 100%;
    overflow: hidden;
    /* 整张图不再可点，拖动才是这里的鼠标手势 */
    cursor: grab;
    user-select: none;
}

.hero-slide > img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 30%;
}

.hero-veil {
    position: absolute;
    inset: 0;
    /* 左半边压得更重：背景图里常常自带大字，不压住会和标题打架 */
    background: linear-gradient(90deg, rgb(10 15 18 / 93%) 0%, rgb(10 15 18 / 72%) 38%, rgb(10 15 18 / 22%) 74%, rgb(10 15 18 / 6%) 100%);
}

.hero-copy {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 8px;
    justify-content: center;
    height: 100%;
    max-width: 620px;
    padding: 0 40px;
}

.hero-kicker {
    margin: 0;
    color: rgb(255 255 255 / 62%);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.16em;
}

.hero-code {
    margin: 0;
    color: #e6b567;
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.06em;
}

.hero-title {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;
    color: #f7f8f5;
    font-family: var(--font-display);
    font-size: clamp(26px, 3vw, 42px);
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1.12;
    text-shadow: 0 2px 24px rgb(0 0 0 / 55%);
    /* 最多两行：再多就压到图上一半了 */
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
}

/* 按标题长度降字号：46 字以上再降到 22px 左右，手机上也不会三行 */
.hero-title.is-long {
    font-size: clamp(20px, 2.3vw, 32px);
}

.hero-title.is-xlong {
    font-size: clamp(17px, 1.8vw, 25px);
}

.hero-meta {
    display: flex;
    gap: 12px;
    margin: 2px 0 6px;
    color: rgb(255 255 255 / 62%);
    font-size: 12px;
}

.hero-actions {
    display: flex;
    gap: 8px;
}

.hero-title-link {
    align-self: flex-start;
    color: inherit;
    text-decoration: none;
}

.hero-title-link:hover .hero-title {
    color: #fff;
    text-decoration: underline;
    text-decoration-color: var(--app-gold);
    text-decoration-thickness: 2px;
    text-underline-offset: 6px;
}

/* 左右箭头：平时淡出，鼠标进到轮播区才出现，键盘聚焦也可见 */
.hero-arrow {
    position: absolute;
    top: 50%;
    display: grid;
    width: 38px;
    height: 38px;
    border: 1px solid rgb(255 255 255 / 22%);
    border-radius: 50%;
    background: rgb(12 18 21 / 46%);
    color: #fff;
    cursor: pointer;
    opacity: 0;
    transform: translateY(-50%);
    transition:
        opacity 160ms ease,
        background 160ms ease;
    place-items: center;
}

.hero-arrow.is-prev {
    left: 14px;
}

.hero-arrow.is-next {
    right: 14px;
}

.hero:hover .hero-arrow,
.hero-arrow:focus-visible {
    opacity: 1;
}

.hero-arrow:hover {
    background: rgb(12 18 21 / 78%);
    border-color: var(--app-gold-line);
}

.hero-dots {
    position: absolute;
    bottom: 18px;
    left: 40px;
    display: flex;
    gap: 6px;
}

.hero-dots button {
    width: 22px;
    height: 3px;
    border: 0;
    border-radius: 999px;
    background: rgb(255 255 255 / 34%);
    cursor: pointer;
    transition:
        background 180ms ease,
        width 180ms ease;
}

.hero-dots button.is-active {
    width: 34px;
    background: var(--app-gold);
}

.hero-count {
    position: absolute;
    right: 20px;
    bottom: 16px;
    color: rgb(255 255 255 / 55%);
    font-family: var(--font-mono);
    font-size: 11px;
}

/* ---------- 通用区块 ---------- */
.home-block {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.block-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
}

.block-head h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 19px;
    font-weight: 600;
    letter-spacing: -0.01em;
}

.block-head p {
    margin: 3px 0 0;
    color: var(--app-muted);
    font-size: 12px;
}

.head-link {
    color: var(--app-muted);
    font-size: 12px;
}

.head-link:hover {
    color: var(--app-gold);
}

/* ---------- 分库推荐：竖版网格（与「更多来自」一致） ---------- */
/* 列数跟媒体库的展示方式走：横版一行 5 部，竖版一行 8 部 */
.home-grid {
    display: grid;
    gap: 16px;
}

.home-grid.is-fanart {
    grid-template-columns: repeat(5, minmax(0, 1fr));
}

.home-grid.is-poster {
    grid-template-columns: repeat(8, minmax(0, 1fr));
}

/* 1440 / 1920 这类常见桌面宽度都保持 8 列，再窄才降 */
@media (max-width: 1280px) {
    .home-grid.is-poster {
        grid-template-columns: repeat(6, minmax(0, 1fr));
    }
}

@media (max-width: 1100px) {
    .home-grid.is-poster {
        grid-template-columns: repeat(5, minmax(0, 1fr));
    }

    .home-grid.is-fanart {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}

@media (max-width: 900px) {
    .home-grid.is-poster {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .home-grid.is-fanart {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
}

@media (max-width: 768px) {
    /* 手机端不分横竖，统一两列 */
    .home-grid.is-poster,
    .home-grid.is-fanart {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
    }

    /* 触屏没有 hover：箭头常显，尺寸小一点免得压住标题 */
    .hero-arrow {
        width: 32px;
        height: 32px;
        opacity: 1;
    }

    .hero-arrow.is-prev {
        left: 8px;
    }

    .hero-arrow.is-next {
        right: 8px;
    }
}

.home-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 72px 20px;
    color: var(--app-muted);
    text-align: center;
}

.home-empty strong {
    color: var(--app-ink);
    font-size: 15px;
}

.home-empty p {
    margin: 0 0 12px;
    font-size: 12px;
}

.empty-icon {
    width: 34px;
    height: 34px;
    color: var(--app-line-strong);
}

.empty-actions {
    display: flex;
    gap: 8px;
}

@media (max-width: 768px) {
    /* 手机端文字压在图片下半部分，上半部分留白让图露出来 */
    .hero-copy {
        justify-content: flex-end;
        /* 底部多留 44px，播放按钮不再压住轮播切换器 */
        padding: 0 18px 46px;
        max-width: 100%;
    }

    .hero-title-link {
    align-self: flex-start;
    color: inherit;
    text-decoration: none;
}

.hero-title-link:hover .hero-title {
    color: #fff;
    text-decoration: underline;
    text-decoration-color: var(--app-gold);
    text-decoration-thickness: 2px;
    text-underline-offset: 6px;
}

.hero:hover .hero-arrow,
.hero-arrow:focus-visible {
    opacity: 1;
}

.hero-arrow:hover {
    background: rgb(12 18 21 / 78%);
    border-color: var(--app-gold-line);
}

.hero-dots {
        bottom: 14px;
    }

    .hero-veil {
        background: linear-gradient(180deg, rgb(10 15 18 / 10%) 0%, rgb(10 15 18 / 40%) 38%, rgb(10 15 18 / 96%) 100%);
    }

    .hero-title {
        font-size: 20px;
        -webkit-line-clamp: 2;
    }

    .hero-title.is-long {
        font-size: 17px;
    }

    .hero-title.is-xlong {
        font-size: 15px;
    }

    /* 手机上 meta 只留年份与时长，类别多了会挤成三行 */
    .hero-meta span:nth-child(3) {
        display: none;
    }

    .hero-kicker {
        font-size: 10px;
    }

    .hero-title-link {
    align-self: flex-start;
    color: inherit;
    text-decoration: none;
}

.hero-title-link:hover .hero-title {
    color: #fff;
    text-decoration: underline;
    text-decoration-color: var(--app-gold);
    text-decoration-thickness: 2px;
    text-underline-offset: 6px;
}

.hero:hover .hero-arrow,
.hero-arrow:focus-visible {
    opacity: 1;
}

.hero-arrow:hover {
    background: rgb(12 18 21 / 78%);
    border-color: var(--app-gold-line);
}

.hero-dots {
        left: 18px;
    }

    .row-scroll {
        grid-auto-columns: 148px;
        gap: 12px;
    }
}
</style>
