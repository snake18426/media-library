<!-- 媒体库浏览器：列表 / 筛选 / 排序 / 分页 / 详情。可指定某个媒体库，也可浏览全部。 -->
<template>
    <div class="page-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">{{ libraryId ? libraryName || '媒体库' : '全部影片' }}
                    <span class="library-count"><b>{{ headerCount }}</b> 部影片<span v-if="filtering" class="library-count-hint">（筛选后）</span></span>
                </h1>
            </div>
            <div class="library-actions">
                <template v-if="selectMode">
                    <span class="select-count">已选 <b>{{ selectedIds.length }}</b></span>
                    <TButton variant="outline" :disabled="!movieList.length" @click="selectAllOnPage">全选本页</TButton>
                    <TButton variant="outline" @click="cancelSelect">取消</TButton>
                    <TButton theme="primary" :loading="rescraping" :disabled="!selectedIds.length" @click="rescrapeSelected">重新刮削</TButton>
                </template>
                <template v-else>
                    <TDropdown class="library-more" trigger="click" :options="libraryActions" :loading="loading" @click="onLibraryAction">
                        <TButton variant="text">
                            操作
                            <template v-slot:suffix>
                                <t-icon name="chevron-down" />
                            </template>
                        </TButton>
                    </TDropdown>
                </template>
            </div>
        </header>

        <section class="library-panel">
            <CFilterBar v-model:query="requestParams" v-model:view="viewMode" :show-view-switch="canSwitchView" />
            <div v-if="activeTagName" class="tag-filter">
                <span class="tag-filter-label">按标签筛选</span>
                <span class="tag-filter-chip">
                    <BookmarkIcon />
                    <span class="tag-filter-name">{{ activeTagName }}</span>
                    <button type="button" class="tag-filter-x" title="清除标签筛选" aria-label="清除标签筛选" @click="clearTagFilter">
                        <CloseIcon />
                    </button>
                </span>
            </div>
            <div v-if="serverNotification" class="scan-notice">
                <span class="notice-dot" />
                {{ serverNotification }}
            </div>

            <div v-if="movieList.length" ref="gridRef" class="library-grid" :class="`is-${viewMode}`">
                <MovieCard
                    v-for="item in movieList"
                    :key="item.id"
                    :item="item"
                    :layout="viewMode"
                    :selectable="selectMode"
                    :selected="selectedIds.includes(item.id)"
                    @open="showMovieDetail"

                    @toggle="toggleSelect"
                />
            </div>

            <!-- 分页：总数按「当前筛选结果」计算；每页条数随列数自动取整行 -->
            <div v-if="resultCount > 0" class="library-pager">
                <TPagination v-model:current="requestParams.page" v-model:page-size="requestParams.pageSize" :total="resultCount" size="small" :page-size-options="[]" />
            </div>

            <div v-else class="empty-state library-empty">
                <MovieClapperIcon class="empty-icon" />
                <strong>这个影库还是空的</strong>
                <p>先在系统设置中填写媒体库目录，然后扫描当前影库。</p>
                <TButton theme="primary" :loading="loading" @click="scanLibrary">扫描当前影库</TButton>
            </div>
        </section>
    </div>

</template>

<script setup lang="ts">
import CFilterBar from './FilterBar.vue'
import MovieCard from './MovieCard.vue'
import { BookmarkIcon, CloseIcon, MovieClapperIcon } from 'tdesign-icons-vue-next'

const props = defineProps<{
    /** 指定媒体库；不传 = 浏览全部 */
    libraryId?: number
    /** 库名，用于标题 */
    libraryName?: string
    /** 从总览页带进来的搜索词 */
    initialSearch?: string
    /** 搜索字段（all / code / title / actors / genres / maker ...），配合 initialSearch 用 */
    initialSearchType?: string
    /** 从标签页带进来的标签 id（精确筛选，按关联表取影片） */
    initialTagId?: number
    /** 该标签的名字，用于显示筛选条 */
    initialTagName?: string
    /** 该库设置里的默认展示方式；不传 = 跟随本地偏好 */
    displayMode?: 'poster' | 'fanart'
    /** 固定展示方式：设了就不读本地偏好、也不给切换（「全部影片」固定横版） */
    fixedLayout?: 'poster' | 'fanart'
    /** 该库设置里的默认排序字段 */
    defaultSort?: string
    /** 该库设置里的默认排序方向 */
    defaultOrder?: 'asc' | 'desc'
}>()

const movieList = useMovieList()
const movieCount = useMovieCount()
/** 当前筛选命中的条数（与影库总量区分开，分页只看它） */
const resultCount = ref(0)

/** 有筛选（标签 / 关键词 / 只看收藏）时，头部显示筛选后的条数，而不是影库总量 */
const filtering = computed(() => Boolean(requestParams.value.tagId || requestParams.value.searchKey || requestParams.value.favorite === '1'))
const headerCount = computed(() => (filtering.value ? resultCount.value : movieCount.value))
const loading = useLoading()
const serverNotification = useNotice()

/** 卡片展示方式：poster = 竖版海报（3:4），fanart = 横版背景图（16:9） */
/** fixedLayout 由页面写死（全部影片固定横版）：初值直接取它，避免先竖版再切横版那一下闪动 */
const viewMode = ref<'poster' | 'fanart'>(props.fixedLayout || props.displayMode || 'poster')
/** 固定布局的页面不显示切换按钮，也不把手动选择写进偏好 */
const canSwitchView = computed(() => !props.fixedLayout)
const VIEW_MODE_KEY = 'vt-library-view-mode'

// 查询参数使用英文枚举；筛选栏的 label 仍是中文
const requestParams = ref<{
    type: string
    searchType: string
    searchKey: string
    /** 标签筛选：标签 id，0 / 空表示不筛 */
    tagId: number
    favorite: string
    sort: string
    order: string
    page: number
    pageSize: number
}>({
    // 不再提供有码/无码切换：单库留空由服务端按库决定，全部视图固定合并两个桶
    type: props.libraryId ? '' : 'all',
    searchType: props.initialSearchType || 'all',
    searchKey: props.initialSearch || '',
    tagId: props.initialTagId || 0,
    favorite: '',
    sort: props.defaultSort || 'code',
    order: props.defaultOrder || 'desc',
    page: 1,
    pageSize: 56
})

const route = useRoute()
const router = useRouter()

/**
 * 首屏状态全部从地址栏还原：刷新、后退、把链接发给别人，看到的都是同一份列表。
 * 参数名沿用页面已有的约定（searchKey / searchType / tagId / tagName / q），不另造一套。
 */
const restoreFromUrl = (): void => {
    const q = route.query
    const text = (key: string): string => (typeof q[key] === 'string' ? String(q[key]) : '')
    const page = Number(q.page)
    const tagId = Number(q.tagId)
    // q 是总览页搜索的老参数，等价于「全部字段」的 searchKey
    const searchKey = text('searchKey') || text('q')
    requestParams.value.searchKey = searchKey
    requestParams.value.searchType = text('searchType') || 'all'
    requestParams.value.tagId = Number.isFinite(tagId) && tagId > 0 ? tagId : 0
    activeTagName.value = text('tagName') || (requestParams.value.tagId ? `#${requestParams.value.tagId}` : '')
    requestParams.value.favorite = text('favorite') === '1' ? '1' : ''
    requestParams.value.sort = text('sort') || props.defaultSort || 'code'
    requestParams.value.order = text('order') === 'asc' ? 'asc' : text('order') === 'desc' ? 'desc' : props.defaultOrder || 'desc'
    requestParams.value.page = Number.isFinite(page) && page > 1 ? Math.floor(page) : 1
    const view = text('view')
    if (canSwitchView.value && (view === 'poster' || view === 'fanart')) viewMode.value = view
}
// 标签筛选的名字：从标签页带进来，清除后为空
// 必须声明在 urlState 之前：watch(urlState) 会立刻求值，晚于它会撞上 const 的 TDZ
const activeTagName = ref(props.initialTagName || (props.initialTagId ? `#${props.initialTagId}` : ''))

const clearTagFilter = (): void => {
    activeTagName.value = ''
    requestParams.value.tagId = 0
    requestParams.value.page = 1
}

/*
 * 首屏还原放在这里：restoreFromUrl 会写 activeTagName，
 * 必须在它初始化之后调用，否则撞 const 的 TDZ（整页 500）。
 */
restoreFromUrl()

/**
 * 地址栏里只放「非默认值」：默认排序、第一页、默认版式都不写，
 * 否则 URL 会变成 ?sort=code&order=desc&page=1&view=fanart 一长串没有信息量的参数。
 */
const urlState = computed<Record<string, string>>(() => {
    const p = requestParams.value
    const out: Record<string, string> = {}
    if (p.searchKey) {
        out.searchKey = p.searchKey
        if (p.searchType && p.searchType !== 'all') out.searchType = p.searchType
    }
    if (p.tagId) {
        out.tagId = String(p.tagId)
        if (activeTagName.value) out.tagName = activeTagName.value
    }
    if (p.favorite === '1') out.favorite = '1'
    if (p.sort && p.sort !== (props.defaultSort || 'code')) out.sort = p.sort
    if (p.order && p.order !== (props.defaultOrder || 'desc')) out.order = p.order
    if (p.page > 1) out.page = String(p.page)
    const defaultView = props.displayMode || 'poster'
    if (canSwitchView.value && viewMode.value !== defaultView) out.view = viewMode.value
    return out
})

const sameQuery = (a: Record<string, unknown>, b: Record<string, string>): boolean => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const key of keys) {
        const left = a[key]
        const right = b[key]
        const leftValue = Array.isArray(left) ? left.join(',') : String(left ?? '')
        if (leftValue !== String(right ?? '')) return false
    }
    return true
}

/*
 * 防抖写回：搜索框是逐字输入的，每敲一个字就改地址栏会拖慢输入，
 * 也会让浏览器历史/路由层做无谓的重渲染。200ms 足够跟手，又不会打断打字。
 */
let urlTimer: ReturnType<typeof setTimeout> | null = null
watch(
    urlState,
    () => {
        if (urlTimer) clearTimeout(urlTimer)
        urlTimer = setTimeout(() => {
            const next = urlState.value
            if (sameQuery(route.query, next)) return
            /*
             * 用 replace 不是 push：筛选与页码只是列表状态的镜像，翻十页不该在历史里堆十条；
             * 而进详情页再后退仍能回到原状态（历史里那条 URL 已经带着参数）。
             */
            void router.replace({ query: { ...next } })
        }, 200)
    },
    { deep: true }
)

onBeforeUnmount(() => {
    if (urlTimer) clearTimeout(urlTimer)
})

// 总览页 / 影片页带着新搜索词进来时同步到筛选栏，避免地址栏与列表不一致
watch(
    () => [props.initialSearch, props.initialSearchType],
    ([key, type]) => {
        requestParams.value.searchKey = key || ''
        requestParams.value.searchType = type || 'all'
        requestParams.value.page = 1
    }
)

/** 本次列表查询的签名：路径 + 所有查询参数，用来判断「数据是不是我的」 */
function listSignature(): string {
    return `${route.path}|${props.libraryId || 0}|${JSON.stringify(requestParams.value)}`
}

/**
 * 进入影片详情前把当前滚动位置存进 sessionStorage，返回列表时按签名还原。
 * keepalive 下实例不销毁，但内容会被别的列表覆盖；不主动存位置，返回后就停在顶部。
 */
const SCROLL_KEY = 'vt-library-scroll'
const rememberScroll = (): void => {
    try {
        sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ sig: listSignature(), top: Math.round(window.scrollY || 0), at: Date.now() }))
    } catch {
        // 隐私模式写不了，忽略
    }
}

const restoreScroll = async (): Promise<void> => {
    let raw = ''
    try {
        raw = sessionStorage.getItem(SCROLL_KEY) || ''
    } catch {
        return
    }
    if (!raw) return
    let sig = ''
    let top = 0
    let at = 0
    try {
        const parsed = JSON.parse(raw) as { sig?: string; top?: number; at?: number }
        sig = String(parsed?.sig || '')
        top = Number(parsed?.top) || 0
        at = Number(parsed?.at) || 0
    } catch {
        return
    }
    // 超过 10 分钟不恢复；签名对不上说明当前是另一个列表（如从详情跳来的筛选），保留条目等匹配的那次激活
    if (!top || Date.now() - at > 10 * 60 * 1000 || sig !== listSignature()) return
    try {
        sessionStorage.removeItem(SCROLL_KEY)
    } catch {
        // 忽略清除失败
    }
    await nextTick()
    // 首帧卡片可能还没把高度撑起来，且路由切换后会把滚动复位到顶部；这里轮询把位置钉回目标，
    // 最多约 1.5s，覆盖高度撑开与路由复位两个窗口，避免位置被压回 0。
    const deadline = Date.now() + 1500
    const apply = (): void => {
        const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
        window.scrollTo(0, Math.min(top, max))
    }
    requestAnimationFrame(() => {
        apply()
        const timer = setInterval(() => {
            if (Date.now() > deadline || window.scrollY >= top - 2) {
                clearInterval(timer)
                return
            }
            apply()
        }, 120)
    })
}

/** 发起请求时记下签名，回来后 onResponse 把它写成「归属」。必须在 fetchMovieList() 调用前初始化 */
let pendingSignature = ''

const { refresh: refreshMovieList, data: movieData } = await fetchMovieList()

/**
 * 用拉回的列表数据初始化共享状态。
 *
 * useFetch 的请求缓存不一定在水合时恢复到客户端；真正跨 SSR / 客户端保留下来的是
 * 下面写进 useState 的 movieList / movieCount。所以首帧条数先以已恢复的 movieList 为准，
 * 避免客户端首帧 resultCount 还是 0、把分页器换成空态提示，和 SSR 出来的结构对不上（hydration mismatch）。
 */
const applyListData = (data: { list: MovieListItem[]; total: number; filtered?: number }): void => {
    movieList.value = data.list
    movieCount.value = data.total
    resultCount.value = data.filtered ?? data.list.length
}

if (movieData.value) {
    applyListData(movieData.value)
} else {
    resultCount.value = movieList.value.length
}

// 数据晚到（客户端重新拉取）时再回填一次，保证条数与列表一致
watch(movieData, (data) => {
    if (data) applyListData(data)
})

/**
 * 每页条数 = 列数 × 行数，保证每一页都铺满整行：
 * 3 列及以上取 3 行（竖版 7 列 = 21，横版 3 列 = 9），手机两列取 5 行 = 10。
 * 列数直接读渲染后的 grid-template-columns，和 CSS 的 auto-fill / 媒体查询保持一致。
 */
const PAGE_ROWS_WIDE = 3
const PAGE_ROWS_NARROW = 5
const gridRef = ref<HTMLElement | null>(null)
let gridObserver: ResizeObserver | null = null

const syncPageSize = (): void => {
    return;
    const el = gridRef.value
    if (!el) return
    const tracks = getComputedStyle(el).gridTemplateColumns.split(/\s+/).filter(Boolean)
    const columns = tracks.length
    if (!columns) return
    const size = columns * (columns >= 3 ? PAGE_ROWS_WIDE : PAGE_ROWS_NARROW)
    if (size === requestParams.value.pageSize) return
    requestParams.value.pageSize = size
    // 条数变了页码会失效，统一回到第一页
    requestParams.value.page = 1
}

/** 列表出现 / 数据刷新后重新观察网格，窗口尺寸变化时再同步一次 */
const observeGrid = (): void => {
    gridObserver?.disconnect()
    const el = gridRef.value
    if (!el) return
    gridObserver = new ResizeObserver(() => syncPageSize())
    gridObserver.observe(el)
    syncPageSize()
}

/*
 * keepalive 页面从别的列表页（比如「全部影片」的系列筛选）退回来时：
 * 组件没重新挂载，但共享的 movieList 已经被别人的结果覆盖，
 * 表现就是「回到列表只剩一部影片，分页数还是旧的」。这里以地址栏为准重同步 + 重拉。
 */
onActivated(() => {
    if (import.meta.server) return
    restoreFromUrl()
    /*
     * 两种情况要重拉：
     * 1) 共享的 movieList 已被别的列表页覆盖（签名对不上）；
     * 2) 地址栏与上次渲染时不同（restoreFromUrl 改了参数，深层 watch 也会触发，这里兜一道）。
     * 都没变就什么都不做 —— 保留滚动位置，也不白发一次请求。
     */
    if (useMovieListOwner().value !== listSignature()) void refreshMovieList()
    void restoreScroll()
})

onMounted(() => {
    /*
     * 版式优先级：地址栏 > 库里配置 > 上次的手动选择。
     * localStorage 只在地址栏没给 view 时兜底；放在 mounted 读，避免 SSR 与水合结果不一致。
     */
    const hasUrlView = route.query.view === 'poster' || route.query.view === 'fanart'
    if (!hasUrlView && !props.fixedLayout && !props.displayMode && localStorage.getItem(VIEW_MODE_KEY) === 'fanart') viewMode.value = 'fanart'
    nextTick(observeGrid)
    void restoreScroll()
})
onBeforeUnmount(() => {
    gridObserver?.disconnect()
    gridObserver = null
})

watch(viewMode, (value) => {
    // 单库的默认值由库设置决定，不要把手动切换写进全局偏好
    // 固定布局的页面不给切，也不要把当前值写进全局偏好
    if (!props.displayMode && !props.fixedLayout) localStorage.setItem(VIEW_MODE_KEY, value)
    // 换布局会改变列数，每页条数要跟着重算
    nextTick(syncPageSize)
})

// keepalive 下从库 A 切到库 B：布局与排序都要跟着新库的设置走
watch(
    () => props.displayMode,
    (value) => {
        if (value) viewMode.value = value
    }
)
watch(
    () => [props.defaultSort, props.defaultOrder],
    ([sort, order]) => {
        requestParams.value.sort = sort || 'code'
        requestParams.value.order = order || 'desc'
        requestParams.value.page = 1
    }
)

function fetchMovieList() {
    pendingSignature = listSignature()
    return useFetch(`/api/movie/list`, {
        query: computed(() => ({ ...requestParams.value, libraryId: props.libraryId || undefined })),
        watch: false,
        onResponse({ response }) {
            response._data.list.forEach((_: MovieListItem) => {
                /*
                 * 列表卡片宽度有限，按需缩放；没图的条目直接给空串，
                 * 以前无条件拼地址，缺背景图的片子每次翻页都在发注定 404 的请求。
                 */
                _.fanartSrc = fanartImageUrl(_, 720)
                _.posterSrc = posterImageUrl(_, 420)
            })
            movieList.value = response._data.list
            movieCount.value = response._data.total
            resultCount.value = response._data.filtered ?? response._data.list.length
            // 认领这份数据：别的列表页之后会把 movieList 覆盖掉，靠这个签名识别
            useMovieListOwner().value = pendingSignature
        }
    })
}

watch(requestParams, () => refreshMovieList(), { deep: true })
// 翻页 / 切库后隐藏的选择会失效，直接退出选择模式
watch(
    () => [requestParams.value.page, props.libraryId, requestParams.value.searchKey],
    () => {
        if (selectMode.value) cancelSelect()
    }
)
watch(
    () => props.libraryId,
    () => {
        movieList.value = []
        /*
         * 换库等于换一份列表：搜索词、标签、只看收藏、排序都回到该库的默认值。
         * 否则从 A 库筛完再点 B 库，会带着 A 的筛选条件看 B（地址栏里也会跟着带过去）。
         */
        requestParams.value.page = 1
        requestParams.value.searchKey = ''
        requestParams.value.searchType = 'all'
        requestParams.value.tagId = 0
        activeTagName.value = ''
        requestParams.value.favorite = ''
        requestParams.value.sort = props.defaultSort || 'code'
        requestParams.value.order = props.defaultOrder || 'desc'
        refreshMovieList()
    }
)

// 列表重新渲染后网格可能换过 DOM 节点，重新挂观察并同步每页条数
watch(movieList, () => nextTick(observeGrid), { flush: 'post' })

/** 扫描：单库按 libraryId；全部视图交给「扫所有库」的任务，一次串起所有库 */
const scanLibrary = async () => {
    movieList.value = []
    loading.value = true
    let lastMsg = ''
    let failed = ''
    if (props.libraryId) {
        const res = await httpGet(`/api/movie/scan?libraryId=${props.libraryId}`)
        if (res.error) failed = res.msg || '扫描任务创建失败'
        else lastMsg = res.msg || ''
    } else {
        const res = await httpPost('/api/video/scan-all', {})
        if (res.error) failed = res.msg || '扫描任务创建失败'
        else lastMsg = (res as { msg?: string }).msg || ''
    }
    loading.value = false
    if (failed) return MessagePlugin.error(failed)
    await MessagePlugin.success(lastMsg || '扫描任务已创建')
}

/* ---------- 批量重新刮削 ---------- */
/** 选择模式：卡片右上角出现勾选，点卡片即选中，不打开详情 */
const selectMode = ref(false)
const selectedIds = ref<string[]>([])
const rescraping = ref(false)

const startSelect = (): void => {
    selectMode.value = true
    selectedIds.value = []
}

/* ---------- 标题行的「更多操作」 ---------- */
const libraryActions = [
    { content: '批量重刮', value: 'rescrape' },
    { content: '扫描影库', value: 'scan' }
]
const onLibraryAction = (item: { value?: string | number }): void => {
    if (item.value === 'rescrape') startSelect()
    else if (item.value === 'scan') void scanLibrary()
}
const cancelSelect = (): void => {
    selectMode.value = false
    selectedIds.value = []
}
const toggleSelect = (item: MovieListItem): void => {
    const index = selectedIds.value.indexOf(item.id)
    if (index >= 0) selectedIds.value.splice(index, 1)
    else selectedIds.value.push(item.id)
}
const selectAllOnPage = (): void => {
    selectedIds.value = movieList.value.map((item) => item.id)
}

/**
 * 批量重新刮削：只更新资料与图片，不移动文件。
 * 数据源用「多源」，具体优先级仍由系统设置决定。
 */
const rescrapeSelected = async (): Promise<void> => {
    if (!selectedIds.value.length) return
    rescraping.value = true
    const res = await httpPost('/api/video/scrape', {
        list: [...selectedIds.value],
        censoredSource: 'multi',
        uncensoredSource: 'multi',
        deleteSourceFolder: false,
        forceRescrape: true,
        source: 'library'
    })
    rescraping.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '创建任务失败')
        return
    }
    MessagePlugin.success(`已提交 ${selectedIds.value.length} 部影片，可在顶栏「任务」查看进度`)
    cancelSelect()
}
/** 点卡片：直接进影片页（详情不再是弹窗）；离开前记下滚动位置，方便返回时还原 */
const showMovieDetail = (item: MovieListItem): void => {
    rememberScroll()
    void navigateTo(movieLink(item))
}

// 扫描 / 整理任务结束后刷新当前媒体库（整理会把新影片归档进来）
const listRevision = useListRevision()
watch(listRevision, () => {
    refreshMovieList()
})
</script>

<style scoped lang="less">
.library-actions {
    display: flex;
    align-items: center;
    gap: 14px;
}

.library-count {
    color: var(--app-muted);
    font-size: 13px;
    margin-left: 10px;
}

.library-count b {
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 20px;
    font-weight: 600;
}

/* 批量选择时头部的已选数量 */
.select-count {
    color: var(--app-muted);
    font-size: 12px;
}

.select-count b {
    color: var(--app-gold);
    font-family: var(--font-mono);
    font-size: 15px;
}

.library-panel {
    display: flex;
    flex-direction: column;
    min-height: 420px;
}

.scan-notice {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    border-bottom: 1px solid var(--app-gold-line);
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
    font-size: 13px;
}

.notice-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--app-gold);
    animation: blink 1.5s ease-in-out infinite;
}

@keyframes blink {
    50% {
        opacity: 0.35;
    }
}

.tag-filter {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 2px 0 10px;
}

.tag-filter-label {
    color: var(--app-faint);
    font-size: 12px;
}

.tag-filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px 4px 10px;
    border: 1px solid var(--app-gold-line);
    border-radius: 999px;
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
    font-size: 12px;
}

.tag-filter-chip svg {
    font-size: 13px;
    opacity: 0.8;
}

.tag-filter-x {
    display: inline-grid;
    width: 18px;
    height: 18px;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    cursor: pointer;
    opacity: 0.7;
    place-items: center;
    transition: background 140ms ease, opacity 140ms ease;
}

.tag-filter-x:hover {
    background: rgb(20 26 29 / 8%);
    opacity: 1;
}

.tag-filter-x svg {
    font-size: 12px;
    opacity: 1;
}

.library-count-hint {
    margin-left: 4px;
    color: var(--app-faint);
    font-size: 12px;
}

.library-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(186px, 1fr));
    gap: 18px;
}

/* 横版模式：卡片更宽，列数随之减少，比例由卡片自己的 16:9 决定 */
.library-grid.is-fanart {
    grid-template-columns: repeat(auto-fill, minmax(350px, 1fr));
    gap: 16px;
}

.library-empty {
    flex: 1;
    min-height: 380px;
}

/* 分页条：与卡片区之间用细线分隔 */
.library-pager {
    display: flex;
    justify-content: center;
    padding: 14px 20px 18px;
}

.empty-icon {
    width: 34px;
    height: 34px;
    color: var(--app-line-strong);
}

@media (max-width: 768px) {
    /* 标题与「···」放同一行，覆盖全局的 column 布局 */
    .page-header {
        align-items: center;
        flex-direction: row;
        justify-content: space-between;
        gap: 12px;
    }

    .library-actions {
        flex: 0 0 auto;
        width: auto;
        justify-content: flex-end;
    }

    /* 批量选择态按钮多，允许换行并占满 */
    .library-actions:has(.select-count) {
        flex: 1 1 auto;
        flex-wrap: wrap;
        justify-content: flex-end;
    }

    .library-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
    }

    /* 窄屏横版也保持两列，卡片变矮即可 */
    .library-grid.is-fanart {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
    }

    .library-pager {
        padding: 12px 12px 16px;
    }
}
</style>
