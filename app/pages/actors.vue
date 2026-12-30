<!-- 演员：从现有影片聚合出来的演员墙；点卡片进入该演员的资料页（独立页面，不是弹窗）。 -->
<template>
    <div class="page-shell actors-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">演员</h1>
                <p class="page-subtitle">
                    共 {{ total }} 位，{{ withAvatar }} 位有头像。
                </p>
            </div>
            <div class="header-actions">
                <TInput v-model="keyword" class="actor-search" placeholder="搜演员名" clearable>
                    <template #suffixIcon>
                        <SearchIcon />
                    </template>
                </TInput>
            </div>
        </header>

        <div class="actor-toolbar">
            <div class="view-switch" role="group" aria-label="排序方式">
                <button type="button" :class="{ 'is-active': sortBy === 'count' }" title="按作品数量排序" @click="sortBy = 'count'">
                    按影片数
                </button>
                <button type="button" :class="{ 'is-active': sortBy === 'name' }" title="按姓名排序" @click="sortBy = 'name'">
                    按姓名
                </button>
            </div>

            <button
                type="button"
                class="fav-toggle"
                :class="{ 'is-active': favoriteOnly }"
                :title="favoriteOnly ? '显示全部演员' : '只看收藏的演员'"
                @click="favoriteOnly = !favoriteOnly"
            >
                <HeartFilledIcon v-if="favoriteOnly" />
                <HeartIcon v-else />
                <span>{{ favoriteOnly ? '显示全部' : '只看收藏' }}</span>
            </button>

            <button type="button" class="filter-trigger" :class="{ 'is-active': filterActive }" @click="filterOpen = true">
                <FilterIcon />
                <span>筛选</span>
                <i v-if="filterActive" class="filter-dot" />
            </button>
        </div>

        <section v-if="filtered.length" class="actors-panel">
            <NuxtLink
                v-for="actor in filtered"
                :key="actor.name"
                :to="`/actor/${actor.id}`"
                class="actor-card"
                :title="`查看「${actor.name}」的资料与作品`"
                @click="rememberScroll"
            >
                <span class="actor-face" :class="{ 'is-empty': !actor.avatar }">
                    <img v-if="actor.avatar" :src="actor.avatar" :alt="actor.name" loading="lazy" />
                    <template v-else>{{ actor.name.slice(0, 1) }}</template>
                </span>
                <button
                    type="button"
                    class="fav-mark"
                    :class="{ 'is-fav': actor.favorite }"
                    :title="actor.favorite ? '取消收藏' : '收藏这位演员'"
                    @click.stop="toggleFavorite(actor)"
                >
                    <HeartFilledIcon v-if="actor.favorite" />
                    <HeartIcon v-else />
                </button>
                <span class="actor-name">{{ actor.name }}</span>
                <span class="actor-count">{{ actor.count }} 部</span>
                <span v-if="actorMeta(actor)" class="actor-meta">{{ actorMeta(actor) }}</span>
            </NuxtLink>
        </section>

        <div v-else class="empty-state">
            <UserCircleIcon class="empty-icon" />
            <strong>{{ keyword || favoriteOnly || filterActive ? '没有匹配的演员' : '还没有演员资料' }}</strong>
            <p>{{ keyword || favoriteOnly || filterActive ? '换个关键词或放宽筛选试试。' : '刮削几部影片后，演员会出现在这里。' }}</p>
        </div>

        <TPagination
            v-if="total > pageSize"
            v-model:current="page"
            v-model:page-size="pageSize"
            :total="total"
            size="small"
            :page-size-options="[]"
            class="actor-pagination"
        />

        <!-- 弹窗走 teleport，SSR 不渲染目标节点；放在页面末尾，避免 ClientOnly 占位节点夹在工具栏与列表之间撑出多余间距 -->
        <ClientOnly>
            <TDialog
                v-model:visible="filterOpen"
                header="筛选演员"
                width="420"
                :footer="false"
                dialog-class-name="filter-dialog"
                attach="body"
                :close-on-overlay-click="true"
                :close-on-esc-keydown="true"
            >
                <div class="filter-panel">
                    <div class="filter-row">
                        <div class="filter-row-head">
                            <span class="filter-row-label">年龄</span>
                            <span class="filter-range-text">{{ ageRange[0] }} – {{ ageRange[1] }} 岁</span>
                        </div>
                        <TSlider v-model="ageRange" range :min="AGE_MIN" :max="AGE_MAX" :step="1" />
                    </div>

                    <div class="filter-row">
                        <div class="filter-row-head">
                            <span class="filter-row-label">身高</span>
                            <span class="filter-range-text">{{ heightRange[0] }} – {{ heightRange[1] }} cm</span>
                        </div>
                        <TSlider v-model="heightRange" range :min="HEIGHT_MIN" :max="HEIGHT_MAX" :step="1" />
                    </div>

                    <div class="filter-foot">
                        <TButton variant="text" :disabled="!filterActive" @click="resetFilters">清除筛选</TButton>
                    </div>
                </div>
            </TDialog>
        </ClientOnly>
    </div>
</template>

<script setup lang="ts">
import type { FetchOptions } from 'nuxt/app'
import {SearchIcon, UserCircleIcon, HeartIcon, HeartFilledIcon, FilterIcon} from 'tdesign-icons-vue-next'

interface ActorSummary {
    id: number
    name: string
    count: number
    aliasCount: number
    avatar: string
    hasProfile: boolean
    latest: number
    favorite: boolean
    height: number | null
    age: number | null
}

definePageMeta({
    keepalive: true
})

const favoriteOnly = ref(false)
const sortBy = ref<'count' | 'name'>('count')

/** 滑块范围边界：贴边表示不限制这一端 */
const AGE_MIN = 18
const AGE_MAX = 60
const HEIGHT_MIN = 140
const HEIGHT_MAX = 185
const ageRange = ref<[number, number]>([AGE_MIN, AGE_MAX])
const heightRange = ref<[number, number]>([HEIGHT_MIN, HEIGHT_MAX])
const filterOpen = ref(false)

const page = ref(1)
const pageSize = ref(48)

const actorQuery = computed(() => {
    const q: Record<string, string> = {page: String(page.value), pageSize: String(pageSize.value)}
    if (favoriteOnly.value) q.favoriteOnly = '1'
    if (sortBy.value !== 'count') q.sort = sortBy.value
    if (ageRange.value[0] > AGE_MIN) q.ageMin = String(ageRange.value[0])
    if (ageRange.value[1] < AGE_MAX) q.ageMax = String(ageRange.value[1])
    if (heightRange.value[0] > HEIGHT_MIN) q.heightMin = String(heightRange.value[0])
    if (heightRange.value[1] < HEIGHT_MAX) q.heightMax = String(heightRange.value[1])
    return q
})

const {data, refresh} = await useFetch<{ list: ActorSummary[]; total: number; withAvatar: number }>('/api/actors', {
    query: actorQuery,
    default: () => ({list: [], total: 0, withAvatar: 0, page: 1, pageSize: 48})
})

/** 弹层筛选是否生效：任一滑块偏离默认边界（收藏是工具栏独立开关，不计入） */
const filterActive = computed(() =>
    ageRange.value[0] > AGE_MIN || ageRange.value[1] < AGE_MAX
    || heightRange.value[0] > HEIGHT_MIN || heightRange.value[1] < HEIGHT_MAX
)

/** 筛选 / 排序 / 收藏条件一变就回到第一页，避免停在旧页码看到空列表 */
watch([sortBy, favoriteOnly, ageRange, heightRange], () => {
    page.value = 1
})

const resetFilters = (): void => {
    ageRange.value = [AGE_MIN, AGE_MAX]
    heightRange.value = [HEIGHT_MIN, HEIGHT_MAX]
}

const toggleFavorite = async (actor: ActorSummary): Promise<void> => {
    const next = !actor.favorite
    actor.favorite = next
    try {
        await $fetch('/api/actor/favorite', {method: 'POST', body: {id: actor.id, favorite: next}} as FetchOptions)
    } catch {
        actor.favorite = !next
        return
    }
    void refresh()
}

const actorMeta = (actor: ActorSummary): string => {
    const parts: string[] = []
    if (actor.height) parts.push(`${actor.height}cm`)
    if (actor.age) parts.push(`${actor.age}岁`)
    return parts.join(' · ')
}

/*
 * 从演员页点进详情再返回时，浏览器恢复的位置经常被「列表还没撑开」压回顶部，
 * 路由的 savedPosition 也不稳。这里在离开前把位置存进 sessionStorage，
 * 回来后等两帧再滚回去 —— 只在「点了卡片」的那次返回生效，从导航进来仍旧从顶部开始。
 */
const SCROLL_KEY = 'vt-actors-scroll'
const rememberScroll = (): void => {
    try {
        sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ top: Math.round(window.scrollY || 0), at: Date.now() }))
    } catch {
        // 隐私模式下写不了，忽略
    }
}

const restoreScroll = async (): Promise<void> => {
    let raw = ''
    try {
        raw = sessionStorage.getItem(SCROLL_KEY) || ''
        if (raw) sessionStorage.removeItem(SCROLL_KEY)
    } catch {
        return
    }
    let top = 0
    let at = 0
    try {
        const parsed = JSON.parse(raw) as { top?: number; at?: number }
        top = Number(parsed?.top) || 0
        at = Number(parsed?.at) || 0
    } catch {
        return
    }
    // 超过 10 分钟就不恢复：多半是隔了很久从别处回到列表，滚到中间反而奇怪
    if (!top || Date.now() - at > 10 * 60 * 1000) return
    await nextTick()
    // 两帧：等卡片和图片把高度撑起来，否则浏览器会把滚动位置压回 0
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top })))
}

/*
 * keepalive 缓存了演员墙：从详情页返回不会重新挂载，局部的排序 / 收藏 / 滑块 / 页码都保留。
 * 首次激活由 useFetch 拉首屏数据；二次激活补拉一次，把详情页改的收藏态同步回列表，
 * 同时恢复离开前的滚动位置（重新挂载走 onMounted，缓存返回走 onActivated，两处都兜住）。
 */
let activatedOnce = false
onActivated(() => {
    void restoreScroll()
    if (!activatedOnce) {
        activatedOnce = true
        return
    }
    void refresh()
})

onMounted(() => {
    void restoreScroll()
})

const list = computed(() => data.value?.list || [])
const total = computed(() => data.value?.total || 0)
const withAvatar = computed(() => data.value?.withAvatar || 0)

const keyword = ref('')
const filtered = computed(() => {
    const needle = keyword.value.trim().toLowerCase()
    if (!needle) return list.value
    return list.value.filter((actor) => actor.name.toLowerCase().includes(needle))
})

useHead({title: '演员'})
</script>

<style scoped>
.actors-shell {
    gap: 18px;
}

.actor-search {
    width: 220px;
}

.actor-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

/* 排序切换：与媒体库竖版 / 横版分段控件同款 */
.view-switch {
    display: flex;
    flex: 0 0 auto;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-soft);
}

.view-switch button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 10px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--app-muted);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: background 160ms ease,
    color 160ms ease;
}

.view-switch button.is-active {
    background: var(--app-surface-raised);
    color: var(--app-ink);
    box-shadow: 0 1px 2px rgb(20 26 29 / 10%);
}

/* 只看收藏：与媒体库列表同款的图标按钮，激活时用金色区分 */
.fav-toggle {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 34px;
    padding: 5px 10px;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: background 160ms ease,
    color 160ms ease,
    border-color 160ms ease;
}

.fav-toggle:hover {
    border-color: var(--app-gold-line);
    color: var(--app-gold);
}

.fav-toggle.is-active {
    border-color: var(--app-gold-line);
    background: var(--app-gold-soft);
    color: var(--app-gold);
}

.fav-toggle svg {
    font-size: 14px;
}

/* 筛选入口：有条件生效时描金 + 圆点 */
.filter-trigger {
    position: relative;
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 5px 12px;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: background 160ms ease,
    color 160ms ease,
    border-color 160ms ease;
}

.filter-trigger:hover {
    border-color: var(--app-gold-line);
    color: var(--app-gold);
}

.filter-trigger.is-active {
    border-color: var(--app-gold-line);
    background: var(--app-gold-soft);
    color: var(--app-gold-ink);
}

.filter-trigger svg {
    font-size: 14px;
}

.filter-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--app-gold);
}

/* 弹层内的筛选区；左右留 10px 给滑块两端 thumb 半宽伸出，避免撑出横向滚动条 */
.filter-panel {
    display: flex;
    flex-direction: column;
    gap: 22px;
    padding: 4px 10px;
}

.filter-row {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.filter-row-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.filter-row-label {
    color: var(--app-ink-soft);
    font-size: 13px;
    font-weight: 600;
}

.filter-range-text {
    color: var(--app-muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
}

.filter-foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    padding-top: 4px;
}

/* 弹窗被 teleport 到 body，scoped 样式够不到内部；兜底禁掉滑块 thumb 两端伸出触发的横向滚动条 */
:global(.filter-dialog .t-dialog__body) {
    overflow-x: hidden;
}

.actors-panel {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 16px;
}

.actor-card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    color: inherit;
    text-decoration: none;
}

.fav-mark {
    position: absolute;
    top: 6px;
    right: 6px;
    display: grid;
    width: 28px;
    height: 28px;
    place-items: center;
    border: none;
    border-radius: 8px;
    background: rgba(0, 0, 0, 0.45);
    color: #fff;
    cursor: pointer;
}

.fav-mark.is-fav {
    color: var(--app-gold);
    background: var(--app-gold-soft);
}

.actor-face {
    display: grid;
    width: 100%;
    aspect-ratio: 3 / 4;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: 12px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-family: var(--font-display);
    font-size: 28px;
    place-items: center;
    transition: border-color 0.16s ease,
    transform 0.16s ease;
}

.actor-face img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.actor-card:hover .actor-face {
    border-color: var(--app-gold-line);
    transform: translateY(-2px);
}

.actor-name {
    width: 100%;
    overflow: hidden;
    color: var(--app-ink);
    font-size: 12px;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.actor-count {
    color: var(--app-faint);
    font-size: 11px;
}

.actor-meta {
    color: var(--app-faint);
    font-size: 11px;
}

.actor-pagination {
    display: flex;
    justify-content: center;
}

.empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 60px 20px;
    border: 1px dashed var(--app-line);
    border-radius: var(--app-radius-lg);
    color: var(--app-muted);
    text-align: center;
}

.empty-icon {
    color: var(--app-faint);
    font-size: 30px;
}

.empty-state p {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
}

@media (max-width: 768px) {
    .actor-search {
        width: 100%;
    }

    .actor-toolbar {
        gap: 10px;
    }

    .actors-panel {
        grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
        gap: 10px;
    }
}
</style>
