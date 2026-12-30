<!-- 库总览：跨库搜索 + 每个库的封面墙入口。 -->
<template>
    <!-- eslint-disable vue/no-multiple-template-root -->
    <div class="page-shell overview-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">媒体库</h1>
                <p class="page-subtitle">按库浏览，或者直接搜一部——不用先想它在哪个库。</p>
            </div>
            <div class="overview-stat">
                <b>{{ totalCount }}</b>
                <span>部影片 · {{ libraries.length }} 个库</span>
            </div>
        </header>

        <section v-if="libraries.length" class="library-cards">
            <button v-for="library in libraries" :key="library.id" type="button" class="library-card" @click="openLibrary(library.id)">
                <img
                    v-if="library.covers[0]"
                    class="card-bg"
                    :src="fanartUrl(library.covers[0])"
                    :alt="library.name"
                    loading="lazy"
                    @error="hideBroken"
                />
                <span class="card-veil" />

                <span class="card-copy">
                    <span class="card-title">
                        {{ library.name }}
                    </span>
                    <span class="card-meta">{{ library.itemCount || 0 }} 部 · {{ latestLabel(library.latestAt) }}</span>
                    <span class="card-folder">{{ library.folder }}</span>
                </span>

            </button>
        </section>

        <div v-else class="overview-empty">
            <strong>还没有媒体库</strong>
            <p>去「系统设置 → 媒体库」添加一个目录，扫描后影片会出现在这里。</p>
            <TButton theme="primary" size="small" @click="go('/settings')">去添加媒体库</TButton>
        </div>

        <button type="button" class="all-entry" @click="go('/library/all')">
            <span class="all-copy">
                <b>全部影片</b>
                <small>不挑库，看全部 {{ totalCount }} 部</small>
            </span>
            <ChevronRightIcon />
        </button>
    </div>
</template>

<script setup lang="ts">
import { ChevronRightIcon } from 'tdesign-icons-vue-next'

interface OverviewLibrary extends Library {
    covers: { id: string; uid?: number; uncensored: boolean; hasPoster?: boolean; hasFanart?: boolean }[]
    latestAt: number
}


/**
 * 用 useFetch 的 data 派生：SSR 与客户端首帧同源，
 * 否则服务端渲染 709、客户端 0，水合必然不一致。
 */
const { data } = await useFetch<{ list: OverviewLibrary[] }>('/api/libraries/overview')
const libraries = computed(() => data.value?.list || [])

const totalCount = computed(() => libraries.value.reduce((sum, library) => sum + (library.itemCount || 0), 0))

/** 库封面底图：优先背景图，缺了用封面（整张卡片不能是空的） */
const fanartUrl = (cover: { id: string; uid?: number; hasPoster?: boolean; hasFanart?: boolean }): string =>
    fanartImageUrl(cover, 720) || posterImageUrl(cover, 520)

/** 单张封面缺失时直接隐藏，剩下的图会自然铺开 */
const hideBroken = (event: Event): void => {
    const img = event.target as HTMLImageElement
    img.style.visibility = 'hidden'
}

const latestLabel = (at: number): string => {
    if (!at) return '暂无影片'
    const days = Math.floor((Date.now() - at) / 86400000)
    if (days <= 0) return '今天有更新'
    if (days === 1) return '昨天更新'
    if (days < 30) return `${days} 天前更新`
    return `最近一次 ${new Date(at).toLocaleDateString('zh-CN')}`
}

const go = (to: string): void => {
    void navigateTo(to)
}
const openLibrary = (id: number): void => {
    void navigateTo(`/library/${id}`)
}
</script>

<style scoped lang="less">
.overview-shell {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.overview-stat {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
}

.overview-stat b {
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 24px;
    line-height: 1.1;
}

.overview-stat span {
    color: var(--app-muted);
    font-size: 11px;
}

/* ---------- 库卡片 ---------- */
.library-cards {
    display: grid;
    /* 卡小一点、密一点：库多的时候一屏能看到更多，不用滚很久 */
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 14px;
}

.library-card {
    position: relative;
    display: block;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-lg);
    background: var(--app-surface-raised);
    text-align: left;
    cursor: pointer;
    transition:
        transform 220ms ease,
        box-shadow 220ms ease,
        border-color 220ms ease;
}

.library-card:hover {
    transform: translateY(-3px);
    border-color: var(--app-gold-line);
    box-shadow: var(--app-shadow-md);
}

/* 一张宽幅背景图 + 三张小海报：比四张碎拼更像「一个库」，也不会把人脸裁成四条 */
.library-card {
    height: 186px;
}

.card-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 520ms ease;
}

.library-card:hover .card-bg {
    transform: scale(1.04);
}

.card-veil {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgb(10 15 18 / 8%) 0%, rgb(10 15 18 / 58%) 46%, rgb(10 15 18 / 94%) 100%);
}

.card-copy {
    position: absolute;
    right: 14px;
    bottom: 12px;
    left: 14px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: #fff;
}

.card-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--font-display);
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
}

/* 类型色点：与设置页的库类型标签同色系，不额外引入色板 */
.card-meta {
    color: rgb(255 255 255 / 82%);
    font-size: 12px;
}

.card-folder {
    display: none;
    overflow: hidden;
    color: rgb(255 255 255 / 46%);
    font-family: var(--font-mono);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* ---------- 全部影片入口 ---------- */
.all-entry {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 14px 18px;
    border: 1px dashed var(--app-gold-line);
    border-radius: var(--app-radius-lg);
    background: #fffdf8;
    text-align: left;
    cursor: pointer;
    transition: border-color 160ms ease;
}

.all-entry:hover {
    border-color: var(--app-gold);
}

.all-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.all-copy b {
    color: var(--app-ink);
    font-size: 14px;
}

.all-copy small {
    color: var(--app-muted);
    font-size: 11px;
}

.all-entry svg {
    color: var(--app-gold);
    font-size: 18px;
}

.overview-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 48px 0;
    color: var(--app-muted);
    text-align: center;
}

.overview-empty strong {
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 16px;
}

.overview-empty p {
    margin: 0;
    font-size: 12px;
}

@media (max-width: 760px) {
    .library-cards {
        grid-template-columns: minmax(0, 1fr);
    }

    .card-covers {
        height: 150px;
    }

    .overview-stat {
        align-items: flex-start;
    }
}
</style>
