<!-- 顶栏全局搜索：输入即出候选（最多 6 条），回车跳搜索页看完整结果。 -->
<template>
    <div ref="rootRef" class="global-search" :class="{ 'is-open': panelOpen }">
        <form ref="fieldRef" class="search-field" @submit.prevent="submit">
            <SearchIcon class="search-icon" />
            <input
                ref="inputRef"
                v-model="keyword"
                type="search"
                class="search-input"
                placeholder="搜影片、类型、标签、演员…"
                spellcheck="false"
                autocomplete="off"
                @focus="onFocus"
                @keydown.esc="onEscape"
            />
            <button v-if="keyword" type="button" class="search-clear" aria-label="清空" @click="reset"><CloseIcon /></button>
            <kbd v-else-if="!isNarrow" class="search-kbd">↵</kbd>
        </form>

        <!-- 面板 teleport 到 body：顶栏有 backdrop-filter，嵌在里面的半透明层会把底层图片重影上来 -->
        <Teleport to="body">
            <Transition name="drop">
                <div v-if="panelOpen" ref="panelRef" class="search-panel" :style="panelStyle" @mouseenter="keepOpen">
                <div v-if="loading && !results.length" class="panel-state">搜索中…</div>

                <div v-if="actorHits.length" class="panel-actors">
                    <div class="panel-head"><span>演员</span></div>
                    <button v-for="actor in actorHits" :key="actor.name" type="button" class="actor-hit" @click="openActor(actor)">
                        <span class="actor-hit-face">
                            <img v-if="actor.avatar" :src="actor.avatar" :alt="actor.name" loading="lazy" />
                            <template v-else>{{ actor.name.slice(0, 1) }}</template>
                        </span>
                        <span class="actor-hit-body">
                            <b>{{ actor.name }}</b>
                            <small>{{ actor.count }} 部作品</small>
                        </span>
                        <span class="actor-hit-arrow">→</span>
                    </button>
                </div>

                <template v-if="results.length">
                    <div class="panel-head">
                        <span>影片</span>
                        <span class="panel-total">{{ total > results.length ? `共 ${total} 条` : `共 ${total} 条` }}</span>
                    </div>

                    <button v-for="item in results" :key="item.id" type="button" class="hit" @click="openHit(item)">
                        <span class="hit-thumb">
                            <img v-if="thumbOf(item)" :src="thumbOf(item)" :alt="item.code || item.title" loading="lazy" @error="markBroken(item.id)" />
                            <span v-else class="hit-thumb-fallback">{{ (item.code || item.title || '?').slice(0, 1) }}</span>
                        </span>
                        <span class="hit-body">
                            <b v-if="item.code" class="code-text">{{ item.code }}</b>
                            <b v-else class="hit-title-only">{{ item.title || item.fileName || '未命名影片' }}</b>
                            <small v-if="item.code">{{ item.title || item.fileName || '未命名影片' }}</small>
                        </span>
                        <span class="hit-meta">
                            <i v-if="yearOf(item)">{{ yearOf(item) }}</i>
                        </span>
                    </button>

                    <!-- 回车 = 完整结果，这条按钮让鼠标用户也能走到同一页 -->
                    <button type="button" class="panel-more" @click="submit">
                        查看全部 <b>{{ total }}</b> 条结果
                        <span>回车</span>
                    </button>
                </template>

                    <div v-else class="panel-state">
                        <span>没有匹配「{{ trimmed }}」的影片</span>
                        <small>试试番号片段、演员名或片名关键词</small>
                    </div>
                </div>
            </Transition>
        </Teleport>
    </div>
</template>

<script setup lang="ts">
import type { FetchOptions } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CloseIcon, SearchIcon } from 'tdesign-icons-vue-next'

/** 手机端展开态空输入点空白时通知父组件收起搜索条 */
const props = withDefaults(defineProps<{ autoCollapse?: boolean }>(), { autoCollapse: false })
const emit = defineEmits<{ (e: 'blankCollapse'): void }>()

/** 候选条数上限：下拉只做「找得到」，完整结果交给搜索页 */
const SUGGEST_LIMIT = 6
const DEBOUNCE_MS = 220

const rootRef = ref<HTMLElement | null>(null)
const fieldRef = ref<HTMLElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
/** 面板挂在 body 上，位置/宽度跟输入框对齐 */
const panelStyle = ref<Record<string, string>>({})

const placePanel = (): void => {
    const field = fieldRef.value
    if (!field) return
    const rect = field.getBoundingClientRect()
    panelStyle.value = {
        top: `${Math.round(rect.bottom + 8)}px`,
        left: `${Math.round(rect.left)}px`,
        width: `${Math.round(rect.width)}px`
    }
}
const keyword = ref('')
const trimmed = computed(() => keyword.value.trim())

const panelOpen = ref(false)
const loading = ref(false)
const results = ref<MovieListItem[]>([])
interface ActorHit {
    id: number
    name: string
    count: number
    avatar: string
}
const actorHits = ref<ActorHit[]>([])
let actorCache: ActorHit[] | null = null

/** 演员结果：接口返回全量，本地按名字/别名过滤，取前 3 位 */
const fetchActors = async (key: string): Promise<void> => {
    if (!actorCache) {
        const res = await $fetch<{ list: ActorHit[] }>('/api/actors').catch(() => ({ list: [] as ActorHit[] }))
        actorCache = res.list || []
    }
    const needle = key.toLowerCase()
    actorHits.value = actorCache.filter((actor) => actor.name.toLowerCase().includes(needle)).slice(0, 3)
}

const openActor = (actor: ActorHit): void => {
    closePanel()
    void navigateTo(`/actor/${actor.id}`)
}
const total = ref(0)
const brokenIds = ref<string[]>([])

/** 窄屏放不下长提示，用短版；桌面才提 Enter 快捷键 */
const isNarrow = ref(false)
onMounted(() => {
    const mq = window.matchMedia('(max-width: 900px)')
    isNarrow.value = mq.matches
    mq.addEventListener('change', (event) => (isNarrow.value = event.matches))
})

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let controller: AbortController | null = null
/** 请求序号：慢请求回来时若已被新输入取代，直接丢弃 */
let requestSeq = 0

const thumbOf = (item: MovieListItem): string => {
    if (brokenIds.value.includes(item.id)) return ''
    // 有封面用封面（小），只有背景图就用横版大一点；都没有返回空串，不发光秃秃的请求
    return item.hasPoster ? posterImageUrl(item, 120) : fanartImageUrl(item, 260)
}
const markBroken = (id: string): void => {
    if (!brokenIds.value.includes(id)) brokenIds.value.push(id)
}

const yearOf = (item: MovieListItem): string => {
    const match = /^(\d{4})/.exec(item.releaseDate || '')
    return match ? match[1] : ''
}

const closePanel = (): void => {
    panelOpen.value = false
}

const onFocus = (): void => {
    if (!trimmed.value) return
    placePanel()
    panelOpen.value = true
}

/** Esc：有面板先收面板，否则手机端空输入时通知父组件收起搜索条 */
const onEscape = (): void => {
    if (panelOpen.value) closePanel()
    else if (props.autoCollapse && !trimmed.value) emit('blankCollapse')
}

/** 鼠标移进面板不该收起（面板已离开 rootRef 的 DOM 子树） */
const keepOpen = (): void => {
    panelOpen.value = true
}

const reset = (): void => {
    keyword.value = ''
    results.value = []
    actorHits.value = []
    total.value = 0
    closePanel()
    inputRef.value?.focus()
}

/** 拉候选：跨两个桶，按番号倒序，只要前 6 条 */
const fetchSuggest = async (key: string): Promise<void> => {
    const seq = ++requestSeq
    controller?.abort()
    controller = new AbortController()
    loading.value = true
    try {
        const res = await $fetch<{ list: MovieListItem[]; filtered: number }>('/api/movie/list', {
            query: { type: 'all', searchType: 'all', searchKey: key, sort: 'code', order: 'desc', page: 1, pageSize: SUGGEST_LIMIT },
            signal: controller.signal
        } as FetchOptions)
        if (seq !== requestSeq) return
        results.value = res.list || []
        void fetchActors(key)
        total.value = res.filtered ?? results.value.length
        placePanel()
        panelOpen.value = true
    } catch {
        if (seq === requestSeq) {
            results.value = []
            total.value = 0
        }
    } finally {
        if (seq === requestSeq) loading.value = false
    }
}

watch(keyword, (value) => {
    if (debounceTimer) clearTimeout(debounceTimer)
    const key = value.trim()
    if (!key) {
        requestSeq += 1
        controller?.abort()
        results.value = []
        total.value = 0
        loading.value = false
        closePanel()
        return
    }
    debounceTimer = setTimeout(() => void fetchSuggest(key), DEBOUNCE_MS)
})

/** 回车：去全部影片页看完整结果（该页筛选栏已承接搜索，无需独立搜索页） */
const submit = (): void => {
    const key = trimmed.value
    if (!key) return
    closePanel()
    inputRef.value?.blur()
    void navigateTo({ path: '/library/all', query: { q: key } })
}

/** 点候选：直接进影片详情，不再绕搜索结果页 */
const openHit = (item: MovieListItem): void => {
    closePanel()
    inputRef.value?.blur()
    void navigateTo(movieLink(item))
}

const onPointerDown = (event: PointerEvent): void => {
    const target = event.target as Node
    const insideField = rootRef.value?.contains(target)
    const insidePanel = panelRef.value?.contains(target)
    if (insideField || insidePanel) return

    if (panelOpen.value) closePanel()
    // 手机端展开态：空输入点空白，通知父组件收起搜索条
    if (props.autoCollapse && !trimmed.value) emit('blankCollapse')
}

const onResize = (): void => {
    if (panelOpen.value) placePanel()
}

/** 供外部（手机端顶栏的搜索图标）展开后自动聚焦输入框 */
const focusInput = (): void => {
    inputRef.value?.focus()
}
defineExpose({ focusInput })

onMounted(() => {
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('resize', onResize)
})
onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('resize', onResize)
    if (debounceTimer) clearTimeout(debounceTimer)
    controller?.abort()
})
</script>

<style scoped>
.global-search {
    position: relative;
    width: 100%;
}

.search-field {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 10px 0 12px;
    border: 1px solid var(--app-line);
    border-radius: 12px;
    background: rgb(255 255 255 / 58%);
    transition:
        border-color 160ms ease,
        background 160ms ease,
        box-shadow 160ms ease;
}

.global-search.is-open .search-field,
.search-field:focus-within {
    border-color: var(--app-gold-line);
    background: rgb(255 255 255 / 92%);
    box-shadow: 0 0 0 3px rgb(183 121 31 / 10%);
}

.search-icon {
    flex: 0 0 auto;
    width: 16px;
    height: 16px;
    color: var(--app-faint);
}

.search-field:focus-within .search-icon {
    color: var(--app-gold);
}

.search-input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    background: transparent;
    color: var(--app-ink);
    font-family: var(--font-body);
    font-size: 13px;
    outline: none;
}

.search-input::placeholder {
    color: var(--app-faint);
}

/* 去掉 search 类型自带的清除叉，统一用自己的按钮 */
.search-input::-webkit-search-cancel-button {
    display: none;
}

.search-kbd {
    flex: 0 0 auto;
    padding: 2px 6px;
    border: 1px solid var(--app-line);
    border-radius: 5px;
    color: var(--app-faint);
    font-family: var(--font-mono);
    font-size: 10px;
    line-height: 1.4;
}

.search-clear {
    display: grid;
    place-items: center;
    flex: 0 0 auto;
    width: 20px;
    height: 20px;
    border: 0;
    border-radius: 50%;
    background: rgb(20 26 29 / 6%);
    color: var(--app-muted);
    cursor: pointer;
}

.search-clear:hover {
    background: rgb(20 26 29 / 12%);
}

.search-clear svg {
    width: 12px;
    height: 12px;
}

/* ---------- 候选面板 ---------- */
.search-panel {
    position: fixed;
    z-index: 80;
    padding: 6px;
    border: 1px solid rgb(217 222 216 / 80%);
    border-radius: 14px;
    /* 挂在 body 上，独立做毛玻璃；位置与宽度由 placePanel 按输入框计算 */
    background: rgb(252 252 249 / 66%);
    box-shadow: var(--app-shadow-lg);
    backdrop-filter: blur(14px) saturate(1.6);
}

.panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px 8px;
    color: var(--app-faint);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.1em;
}

.panel-total {
    color: var(--app-muted);
    font-family: var(--font-mono);
    letter-spacing: 0;
}

.hit {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 7px 8px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    cursor: pointer;
    text-align: left;
}

.hit:hover,
.hit:focus-visible {
    background: rgb(183 121 31 / 8%);
    outline: none;
}

.hit-thumb {
    display: grid;
    place-items: center;
    flex: 0 0 34px;
    width: 34px;
    height: 46px;
    overflow: hidden;
    border-radius: 6px;
    background: var(--app-surface-soft);
}

.hit-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

/* 演员结果：一行一个小卡片，点进去看资料页 */
.panel-actors {
    padding-bottom: 6px;
    margin-bottom: 6px;
    border-bottom: 1px solid var(--app-line);
}

.actor-hit {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 6px 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
}

.actor-hit:hover {
    background: var(--app-surface-soft);
}

.actor-hit-face {
    display: grid;
    width: 30px;
    height: 30px;
    flex: none;
    overflow: hidden;
    border-radius: 50%;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 12px;
    place-items: center;
}

.actor-hit-face img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.actor-hit-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
}

.actor-hit-body b {
    overflow: hidden;
    color: var(--app-ink);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.actor-hit-body small {
    color: var(--app-faint);
    font-size: 10px;
}

.actor-hit-arrow {
    color: var(--app-faint);
    font-size: 12px;
}

.hit-thumb-fallback {
    color: var(--app-faint);
    font-family: var(--font-display);
    font-size: 15px;
    font-weight: 600;
}

.hit-body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
}

.hit-body b {
    color: var(--app-gold);
    font-family: var(--font-mono);
    font-size: 12px;
    font-weight: 700;
}

.hit-title-only {
    overflow: hidden;
    color: var(--app-ink);
    font-family: var(--font-body) !important;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.hit-body small {
    overflow: hidden;
    color: var(--app-muted);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.hit-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
}

.hit-meta i {
    color: var(--app-faint);
    font-family: var(--font-mono);
    font-size: 10px;
    font-style: normal;
}

.hit-meta .is-uncensored {
    padding: 1px 5px;
    border-radius: 4px;
    background: rgb(127 184 177 / 18%);
    color: #3d6f69;
}

.panel-more {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    width: 100%;
    margin-top: 4px;
    padding: 9px;
    border: 0;
    border-top: 1px solid var(--app-line);
    background: transparent;
    color: var(--app-muted);
    font-size: 11px;
    cursor: pointer;
}

.panel-more b {
    color: var(--app-ink);
    font-family: var(--font-mono);
}

.panel-more span {
    padding: 1px 5px;
    border: 1px solid var(--app-line);
    border-radius: 4px;
    color: var(--app-faint);
    font-family: var(--font-mono);
    font-size: 9px;
}

.panel-more:hover {
    color: var(--app-ink);
}

.panel-state {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 18px 12px 20px;
    color: var(--app-muted);
    font-size: 12px;
    text-align: center;
}

.panel-state small {
    color: var(--app-faint);
    font-size: 11px;
}

.drop-enter-active,
.drop-leave-active {
    transition:
        opacity 140ms ease,
        transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.drop-enter-from,
.drop-leave-to {
    opacity: 0;
    transform: translateY(-6px);
}


</style>
