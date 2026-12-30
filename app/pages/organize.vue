<!-- 视频整理：对已入库影片做整理（未整理 / 已整理两个筛选），支持改番号、排序与发起整理。 -->
<template>
    <!-- eslint-disable vue/no-multiple-template-root -->
    <div class="page-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">视频整理</h1>
                <p class="page-subtitle">扫描本地目录，补全元数据与图片，再按模板归档到媒体库。</p>
            </div>
            <div class="header-actions">
                <div v-if="libraryList.length" class="library-pick">
                    <span>整理到</span>
                    <TSelect :model-value="currentLibrary?.id" size="small" class="pick-select" @update:model-value="pickLibrary">
                        <TOption v-for="lib in libraryList" :key="lib.id" :value="lib.id" :label="lib.name" />
                    </TSelect>
                </div>
            </div>
            <div class="header-stats">
                <div class="stat">
                    <b>{{ pendingList.length }}</b>
                    <span>未整理</span>
                </div>
                <div class="stat">
                    <b>{{ organizedList.length }}</b>
                    <span>已整理</span>
                </div>
            </div>
        </header>

        <div class="workspace">
            <aside class="tool-rail">
                <CToolbar :library="currentLibrary" />
            </aside>

            <section class="surface-panel list-panel">
                <div class="panel-header list-header">
                    <div class="list-tabs">
                        <button type="button" :class="{ 'is-active': selectedListType === 'pending' }" @click="selectedListType = 'pending'">
                            未整理
                            <span>{{ pendingList.length }}</span>
                        </button>
                        <button type="button" :class="{ 'is-active': selectedListType === 'organized' }" @click="selectedListType = 'organized'">
                            已整理
                            <span>{{ organizedList.length }}</span>
                        </button>
                    </div>
                    <div class="list-meta">{{ serverNotification || `已扫描到 ${pendingList.length} 个视频文件` }}</div>
                </div>

                <div v-if="!currentList.length && !loading" class="panel-empty">
                    <strong>还没有{{ selectedListType === 'pending' ? '未整理' : '已整理' }}的影片</strong>
                    <p>{{ selectedListType === 'pending' ? '在左侧选好目标库与过滤条件，然后开始扫描：扫到的影片会直接入库，整理过之后才从这里消失。' : '整理完成（抓到资料与图片）的影片会出现在这里，随时可以再整理一遍。' }}</p>
                </div>

                <div ref="tableWrap" class="table-wrap">
                    <TTable
                        ref="selection"
                        :key="columnKey"
                        :loading="loading"
                        table-layout="fixed"
                        size="small"
                        row-key="id"
                        :columns="currentColumns"
                        :data="currentList"
                        hover
                        class="media-table"
                        height="100%"
                        lazy-load
                        :scroll="{ type: 'virtual', rowHeight: 76, bufferSize: 14 }"
                        :sort="sortInfo"
                        @sort-change="onSortChange"
                        @select-change="onRowClick"
                    >
                        <template #FullPath="{ row }">
                            <div class="path-cell" :title="row.filePath">{{ row.filePath }}</div>
                        </template>
                        <template #Number="{ row }">
                            <div class="code-cell">
                                <template v-if="editingVideo === row.id">
                                    <TInput ref="codeInput" v-model="newCode" size="small" class="code-input" @enter="editCode(row)" />
                                    <div class="code-actions">
                                        <TButton :loading="loading" size="small" theme="primary" @click="editCode(row)">保存</TButton>
                                        <TButton :loading="loading" size="small" variant="text" @click="editingVideo = ''">取消</TButton>
                                    </div>
                                </template>
                                <template v-else>
                                    <button type="button" class="code-link code-text" @click="accessUrl = `${row.sourceUrl}`">{{ row.code || '—' }}</button>
                                    <div class="code-tags">
                                        <span v-if="row.uncensored" class="mini-tag is-green">无码</span>
                                        <span v-if="row.multiPart" class="mini-tag is-amber">分集</span>
                                        <span v-if="row.aiUncensored" class="mini-tag is-violet" title="AI 去码">AI</span>
                                        <span v-if="row.chineseSubtitle" class="mini-tag is-cyan" title="中文字幕">中字</span>
                                        <button type="button" class="edit-code" title="修改番号" @click="enterEditMode(row)"><Edit2Icon /></button>
                                    </div>
                                </template>
                            </div>
                        </template>
                        <template #Title="{ row }">
                            <div class="title-cell" :title="row.title">
                                <template v-if="row.title">{{ row.title }}</template>
                                <span v-else-if="row.hasMetadata" class="title-empty">—</span>
                                <span v-else class="title-pending">待刮削</span>
                            </div>
                        </template>
                        <template #Series="{ row }">
                            <div class="meta-cell">
                                <span>{{ row.releaseDate || '—' }}</span>
                                <button v-if="row.series" type="button" class="meta-link" @click="accessUrl = `https://javbus.com/search/${row.series}&type=5`">
                                    {{ row.series }}
                                </button>
                            </div>
                        </template>
                        <template #Poster="{ row }">
                            <div class="thumb-cell is-poster" :class="{ 'is-empty': !hasThumb(row, 'poster') }">
                                <ClientOnly v-if="hasThumb(row, 'poster')">
                                    <t-image-viewer close-on-overlay :images="[row.posterSrc]">
                                        <template #trigger="{ open }">
                                            <img :src="row.posterSrc" alt="" loading="lazy" @click="open" @error="markThumbBroken(row, 'poster')" />
                                        </template>
                                    </t-image-viewer>
                                </ClientOnly>
                                <span
                                    v-else
                                    class="thumb-hint"
                                    :class="{ 'is-action': canCropPoster(row) }"
                                    :title="canCropPoster(row) ? '点击裁剪封面' : '尚未生成封面'"
                                    @click="requestCropPoster(row)"
                                >
                                    待生成
                                </span>
                            </div>
                        </template>
                        <template #Fanart="{ row }">
                            <div class="thumb-cell is-fanart" :class="{ 'is-empty': !hasThumb(row, 'fanart') }">
                                <ClientOnly v-if="hasThumb(row, 'fanart')">
                                    <t-image-viewer close-on-overlay :images="[row.fanartSrc]">
                                        <template #trigger="{ open }">
                                            <img :src="row.fanartSrc" alt="" loading="lazy" @click="open" @error="markThumbBroken(row, 'fanart')" />
                                        </template>
                                    </t-image-viewer>
                                </ClientOnly>
                                <span v-else class="thumb-hint">待生成</span>
                            </div>
                        </template>
                        <template #Star="{ row }">
                            <div class="actors-cell">
                                <button
                                    v-for="item in row.actors?.slice(0, 2)"
                                    :key="item"
                                    type="button"
                                    class="meta-link"
                                    @click="accessUrl = `https://javbus.com/searchstar/${item}`"
                                >
                                    {{ item }}
                                </button>
                                <span v-if="(row.actors?.length || 0) > 2" class="more-count">+{{ row.actors.length - 2 }}</span>
                                <span v-if="!row.actors?.length" class="empty-text">—</span>
                            </div>
                        </template>
                        <template #Production="{ row }">
                            <div class="production-cell">
                                <span v-if="row.director"><i>导演</i>{{ row.director }}</span>
                                <span v-if="row.maker"><i>制作</i>{{ row.maker }}</span>
                                <span v-if="row.studio"><i>发行</i>{{ row.studio }}</span>
                            </div>
                        </template>
                    </TTable>
                </div>

                <div v-if="selectedPendingList.length" class="selection-bar">
                    已选择 <b>{{ selectedPendingList.length }}</b> 个视频
                    <template v-if="selectedListType === 'organized'">
                        <TButton size="small" theme="primary" :loading="loading" @click="rescrapeOrganized">重新刮削选中</TButton>
                        <span>只更新资料与图片，不会移动文件</span>
                    </template>
                    <span v-else>在左侧「刮削选项」中开始整理</span>
                </div>
            </section>
        </div>
    </div>

    <ClientOnly>
        <!-- 预览用 TDialog：可拖拽、ESC 关闭、深浅色都跟着主题走，不必自己维护一套弹窗 -->
        <TDialog
            v-model:visible="previewVisible"
            :header="accessUrl"
            :footer="false"
            draggable
            placement="center"
            dialog-class-name="preview-dialog"
            :dialog-style="{ padding: '0', width: '94vw', maxWidth: '94vw', height: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }"
        >
            <iframe :src="accessUrl" class="preview-frame" title="站点预览" />
        </TDialog>
    </ClientOnly>

    <CropDialog v-model:visible="cropDialogVisible" :movie="cropTarget" @cropped="onCropped" />
</template>

<script setup lang="ts">
import CropDialog from '../components/video/CropDialog.vue'
import CToolbar from '../components/scrape/Toolbar.vue'
import { scrapeColumns, requestUrls } from '../composables/scrape.ts'
import { Edit2Icon } from 'tdesign-icons-vue-next'

definePageMeta({
    keepalive: true
})
useHead({
    title: '视频整理'
})
const route = useRoute()
/** 媒体库列表：整理必须以某个库为目标（源目录与归档目录都是它） */
const { data: librariesData } = await useFetch<{ list?: Library[] }>('/api/libraries')
const libraryList = computed(() => librariesData.value?.list || [])
/** 当前整理目标：URL ?libraryId 优先，没带就用第一个库 */
const currentLibrary = computed<Library | null>(() => {
    const id = Number(route.query.libraryId) || 0
    if (id) return libraryList.value.find((lib) => lib.id === id) || null
    return libraryList.value[0] || null
})
const pickLibrary = (id: number): void => {
    void navigateTo(`/organize?libraryId=${id}`)
}

const accessUrl = ref('')
const sortInfo = ref({
    sortBy: '',
    descending: false
})
/** 是否展示右侧站点预览弹窗（由 accessUrl 是否为空决定） */
/** 预览弹窗的开关与 accessUrl 绑在一起：关掉就把地址清空 */
const previewVisible = computed({
    get: () => !!accessUrl.value,
    set: (value: boolean) => {
        if (!value) accessUrl.value = ''
    }
})

const selectedPendingList = useSelectWaitVideoList()
const organizedList = useVideoList()
const waitingList = useWaitVideoList()
const loading = useLoading()
const currentWorkStatus = useWorkState()
const serverNotification = useNotice()
const editingVideo = ref('')
const selectedListType = ref('pending')

/**
 * 缩略图展示判定。
 * 封面与背景分别判断：只有背景图时就只显示背景图，不能因为缺封面两张都变成占位。
 * 加载失败的行记录在 Set 中，不再反复重试。
 */
const brokenThumbs = reactive(new Set<string>())
const hasThumb = (row: MovieListItem, kind: 'poster' | 'fanart'): boolean => {
    // 旧数据没有单张标记时回退到 hasImages，避免已有列表突然全部变成占位
    const exists = (kind === 'poster' ? row.hasPoster : row.hasFanart) ?? row.hasImages
    return Boolean(exists) && !brokenThumbs.has(`${row.id}:${kind}`)
}
const markThumbBroken = (row: MovieListItem, kind: 'poster' | 'fanart'): void => {
    brokenThumbs.add(`${row.id}:${kind}`)
}

/** 缺封面但已有背景图：可以直接裁剪，不必重走整条整理流程 */
const canCropPoster = (row: MovieListItem): boolean => row.hasFanart === true && !row.hasPoster

/** 裁剪弹窗状态：三种裁剪方式在弹窗里选择，逻辑收在 CropDialog 组件内 */
const cropDialogVisible = ref(false)
const cropTarget = ref<MovieListItem | null>(null)

/** 打开裁剪弹窗 */
const requestCropPoster = (row: MovieListItem): void => {
    if (!canCropPoster(row)) return
    cropTarget.value = row
    cropDialogVisible.value = true
}

/** 裁剪完成：同步当前行的封面状态，缩略图换新地址避免缓存 */
const onCropped = (id: string): void => {
    const row = cropTarget.value
    if (!row || row.id !== id) return
    row.hasPoster = true
    row.hasImages = Boolean(row.hasFanart)
    brokenThumbs.delete(`${row.id}:poster`)
    row.posterSrc = `/api/image/video?type=${row.uncensored ? 'uncensored' : 'censored'}&name=poster&key=${encodeURIComponent(row.id)}&v=${Date.now()}`
}

/** 当前 tab 对应的数据源：待整理 / 已整理 */
/** 待整理按当前目标库筛：多库各自的未归档文件不会混在一起 */
const pendingList = computed(() => {
    const libraryId = currentLibrary.value?.id
    if (!libraryId) return waitingList.value
    // 没有库归属的老条目一并显示，避免它们从列表里消失
    return waitingList.value.filter((item) => !item.libraryId || item.libraryId === libraryId)
})

const currentList = computed(() => (selectedListType.value === 'pending' ? pendingList.value : organizedList.value))

/** 列表可用宽度；用于按档位收起空列，避免固定列宽把文字压成竖排 */
const tableWrap = ref<HTMLElement | null>(null)
const availableWidth = ref(0)
let tableObserver: ResizeObserver | null = null

onMounted(() => {
    if (!tableWrap.value) return
    tableObserver = new ResizeObserver((entries) => {
        availableWidth.value = entries[0]?.contentRect.width ?? 0
    })
    tableObserver.observe(tableWrap.value)
})

onBeforeUnmount(() => {
    tableObserver?.disconnect()
    tableObserver = null
})

/**
 * keepalive 页面切回来时不重新挂载，列表会停留在上次的旧数据，
 * 因此每次重新激活都补拉一次（首次激活由 useFetch 负责，跳过避免重复请求）。
 */
let activatedOnce = false
onActivated(() => {
    if (!activatedOnce) {
        activatedOnce = true
        return
    }
    refreshPendingList()
})

/**
 * 表格列：已整理列表不显示多选列；
 * 宽度不足时按优先级隐藏低价值列（片商 → 演员 → 背景）。
 * 待整理阶段这几列本来就为空，收起后不会丢信息。
 */
const currentColumns = computed(() => {
    // 两个列表都保留多选列：待整理用于整理，已整理用于批量重新刮削
    let columns = [...scrapeColumns]
    const width = availableWidth.value
    if (!width) return columns
    if (width < 1024) columns = columns.filter((_) => _.colKey !== 'Production')
    if (width < 884) columns = columns.filter((_) => _.colKey !== 'Star')
    if (width < 744) columns = columns.filter((_) => _.colKey !== 'Fanart')
    return columns
})

/**
 * 列集合签名。
 * TDesign 的虚拟滚动在列数变化时需要重建表格，否则内部列宽缓存会错位，表现为整张表不渲染。
 */
const columnKey = computed(() => currentColumns.value.map((_) => String(_.colKey)).join('|'))

const { refresh: refreshPendingList } = await useFetch(requestUrls.pendingList, {
    method: 'GET',
    onResponse({ response }) {
        if (response._data.error) {
            return MessagePlugin.error(response._data.msg)
        }
        response._data.pending.forEach((_: MovieListItem) => {
            _.fanartSrc = `/api/image/video?type=${_.uncensored ? 'uncensored' : 'censored'}&name=fanart&key=${encodeURI(_.id)}&w=240`
            _.posterSrc = `/api/image/video?type=${_.uncensored ? 'uncensored' : 'censored'}&name=poster&key=${encodeURI(_.id)}&w=180`
        })
        response._data.organized.forEach((_: MovieListItem) => {
            _.fanartSrc = `/api/image/video?type=${_.uncensored ? 'uncensored' : 'censored'}&name=fanart&key=${encodeURI(_.id)}&w=240`
            _.posterSrc = `/api/image/video?type=${_.uncensored ? 'uncensored' : 'censored'}&name=poster&key=${encodeURI(_.id)}&w=180`
        })
        waitingList.value = response._data.pending
        organizedList.value = response._data.organized
        currentWorkStatus.value = response._data.state
        // 整理成功的影片已从待整理移除，同步清掉对应的勾选，避免统计数与实际不符
        if (selectedPendingList.value.length) {
            const pendingIds = new Set(response._data.pending.map((_: MovieListItem) => String(_.id)))
            selectedPendingList.value = selectedPendingList.value.filter((id) => pendingIds.has(String(id)))
        }
    }
})

/**
 * 服务端任务结束（扫描 / 整理成功，或异常结束）后会自增版本号，
 * 这里重新拉一次列表：整理成功的影片即从「待整理」消失、出现在「已整理」。
 * 之前靠提示文案“有进度 → 清空”的转折来刷新，但整理流程不写提示，所以整理完不会刷新。
 */
const listRevision = useListRevision()
watch(listRevision, () => {
    refreshPendingList()
})

const codeInput = ref<{ focus: (options?: { cursor?: string }) => void } | null>(null)
const newCode = ref('')
/** 进入番号行内编辑，并自动聚焦输入框 */
const enterEditMode = async (row: MovieListItem) => {
    editingVideo.value = row.id
    newCode.value = row.code
    await nextTick()
    codeInput.value?.focus({ cursor: 'all' })
}
/** 提交番号修改：本地校验后调用 /api/video/edit，并同步当前行 */
const editCode = async (row: MovieListItem) => {
    if (!newCode.value) {
        return MessagePlugin.error('请输入识别码！')
    }
    if (row.code === newCode.value.trim()) {
        return MessagePlugin.error('识别码未发生变化！')
    }
    loading.value = true
    const res = await httpPost(requestUrls.updateCode, {
        code: newCode.value,
        id: row.id
    })
    loading.value = false
    if (res.error) {
        return MessagePlugin.error(res.msg)
    }
    row.code = newCode.value
    await MessagePlugin.success(res.msg)
    editingVideo.value = ''
}
/** 表格排序：TDesign 会回传当前排序与排序后的数据源 */
const onSortChange = (e: unknown, options: unknown) => {
    sortInfo.value = e as { sortBy: string; descending: boolean }
    waitingList.value = (options as { currentDataSource: MovieListItem[] }).currentDataSource
}
/** 多选变化：保存的是行 key（id），整理接口按 id 列表筛选 */
const onRowClick = (value: (string | number)[]) => {
    selectedPendingList.value = value
}

/** 切换列表时清空选择，避免把「已整理」的 id 带到待整理任务里 */
watch(selectedListType, () => {
    selectedPendingList.value = []
})

/**
 * 已整理影片批量重新刮削：只更新资料与图片，不移动文件。
 * 数据源用「多源」兜底，具体优先级仍由服务端设置决定。
 */
const rescrapeOrganized = async () => {
    if (!selectedPendingList.value.length) {
        return MessagePlugin.error('请选择要重新刮削的影片！')
    }
    loading.value = true
    const res = await httpPost(requestUrls.scrape, {
        list: selectedPendingList.value,
        libraryId: currentLibrary.value?.id,
        censoredSource: 'multi',
        uncensoredSource: 'multi',
        deleteSourceFolder: false,
        forceRescrape: true,
        source: 'organized'
    })
    loading.value = false
    if (res.error) {
        return MessagePlugin.error(res.msg)
    }
    selectedPendingList.value = []
    await MessagePlugin.success(res.msg)
}
</script>

<style scoped lang="less">
/* 固定在视口内：页面本身不滚动，列表在表格内部滚动 */
.page-shell {
    height: 100%;
    min-height: 0;
}

.workspace {
    display: grid;
    grid-template-columns: 352px minmax(0, 1fr);
    gap: 18px;
    flex: 1;
    min-height: 0;
    align-items: stretch;
}

.header-actions {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-left: auto;
}

.library-pick {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--app-muted);
    font-size: 12px;
}

.pick-select {
    width: 168px;
}

.header-stats {
    display: flex;
    gap: 10px;
}

.stat {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 92px;
    padding: 10px 16px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: rgb(255 255 255 / 52%);
}

.stat b {
    font-family: var(--font-display);
    font-size: 24px;
    font-weight: 600;
    line-height: 1;
}

.stat span {
    color: var(--app-muted);
    font-size: 11px;
}

.tool-rail {
    min-width: 0;
}

.list-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
}

.list-header {
    padding: 10px 14px 10px 18px;
}

.list-tabs {
    display: flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-soft);
}

.list-tabs button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 13px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--app-muted);
    font-size: 13px;
    cursor: pointer;
    transition:
        background 160ms ease,
        color 160ms ease;
}

.list-tabs button span {
    padding: 0 5px;
    border-radius: 999px;
    background: rgb(20 26 29 / 6%);
    font-family: var(--font-mono);
    font-size: 11px;
}

.list-tabs button.is-active {
    background: var(--app-surface-raised);
    color: var(--app-ink);
    box-shadow: 0 1px 2px rgb(20 26 29 / 10%);
}

.list-meta {
    color: var(--app-muted);
    font-size: 11px;
}

.table-wrap {
    flex: 1;
    min-height: 0;
    margin: 0;
    /* 列宽固定后，窄屏改为横向滚动，避免每列被压成竖排文字 */
    overflow-x: auto;
    overflow-y: hidden;
}

.media-table {
    min-width: 0;
}

.table-wrap :deep(.t-table),
.table-wrap :deep(.t-table__content) {
    height: 100% !important;
}

.panel-empty {
    position: absolute;
    z-index: 3;
    inset: 56px 0 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: var(--app-surface-raised);
    color: var(--app-muted);
    text-align: center;
}

.panel-empty strong {
    color: var(--app-ink-soft);
    font-size: 16px;
    font-weight: 600;
}

.panel-empty p {
    max-width: 40ch;
    margin: 0;
    font-size: 13px;
}

.media-table :deep(.t-table) {
    background: transparent;
}

.media-table :deep(th) {
    height: 38px;
    border-color: var(--app-line) !important;
    background: var(--app-surface-soft) !important;
    color: var(--app-muted) !important;
    font-size: 12px !important;
    font-weight: 600 !important;
}

.media-table :deep(td) {
    padding: 7px 10px !important;
    border-color: var(--app-line) !important;
    vertical-align: middle;
}

.media-table :deep(.t-table__row--hover) {
    background: #fafaf7;
}

.path-cell {
    max-width: 210px;
    overflow: hidden;
    color: var(--app-muted);
    font-family: var(--font-mono);
    font-size: 11px;
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.code-cell {
    display: flex;
    flex-direction: column;
    gap: 5px;
    align-items: flex-start;
}

.code-link {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--app-ink);
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
}

.code-link:hover {
    color: var(--app-gold);
}

.code-tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
}

.mini-tag {
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 11px;
    line-height: 1.5;
}

.mini-tag.is-green {
    background: #e7f3ea;
    color: #28633b;
}

.mini-tag.is-amber {
    background: var(--app-gold-soft);
    color: #7a4e0a;
}

/* AI 去码 / 中文字幕：文件名的 -U / -C 标记，低饱和以免抢主信息 */
.mini-tag.is-violet {
    background: #efeaf9;
    color: #5b4a91;
}

.mini-tag.is-cyan {
    background: #e4f2f4;
    color: #2b6472;
}

.edit-code {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--app-faint);
    cursor: pointer;
}

.edit-code:hover {
    background: var(--app-surface-soft);
    color: var(--app-ink);
}

.edit-code svg {
    width: 13px;
    height: 13px;
}

.code-input {
    width: 120px;
}

.code-actions {
    display: flex;
    gap: 2px;
}

.title-cell {
    display: -webkit-box;
    overflow: hidden;
    color: var(--app-ink-soft);
    font-size: 13px;
    line-height: 1.5;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
}

.title-pending,
.title-empty {
    color: var(--app-faint);
    font-size: 11px;
    letter-spacing: 0.3px;
}

.meta-cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    color: var(--app-muted);
    font-size: 11px;
}

.meta-link {
    max-width: 180px;
    padding: 0;
    overflow: hidden;
    border: 0;
    background: transparent;
    color: var(--app-ink-soft);
    font-size: 11px;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
}

.meta-link:hover {
    color: var(--app-gold);
}

.thumb-cell {
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: 5px;
    background: var(--app-surface-soft);
}

/* 无图时用虚线占位替代破图，尺寸与缩略图保持一致，列表不会跳动 */
.thumb-cell.is-empty {
    display: grid;
    place-items: center;
    border-style: dashed;
    background: transparent;
}

.thumb-hint {
    color: var(--app-faint);
    font-size: 11px;
    letter-spacing: 0.4px;
    white-space: nowrap;
}

/* 可裁剪状态：给一个明确的可点击暗示 */
.thumb-hint.is-action {
    color: #7a4e0a;
    text-decoration: underline dotted;
    cursor: pointer;
}

.thumb-hint.is-action:hover {
    color: var(--app-ink);
}

.thumb-cell.is-empty:has(.thumb-hint.is-action):hover {
    border-color: var(--app-gold);
    background: var(--app-gold-soft);
}

.thumb-cell img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    cursor: zoom-in;
}

.thumb-cell.is-poster {
    width: 42px;
    height: 58px;
}

.thumb-cell.is-fanart {
    width: 76px;
    height: 44px;
}

.actors-cell {
    display: flex;
    flex-wrap: wrap;
    gap: 3px 7px;
    align-items: center;
}

.more-count,
.empty-text {
    color: var(--app-faint);
    font-size: 11px;
}

.production-cell {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--app-muted);
    font-size: 11px;
}

.production-cell span {
    max-width: 190px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.production-cell i {
    margin-right: 5px;
    color: var(--app-faint);
    font-style: normal;
}

.selection-bar {
    position: sticky;
    bottom: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 11px 18px;
    border-top: 1px solid var(--app-gold-line);
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
    font-size: 13px;
}

.selection-bar b {
    font-family: var(--font-display);
    font-size: 16px;
}

.selection-bar span {
    margin-left: auto;
    color: #94702f;
    font-size: 11px;
}

.preview-frame {
    flex: 1;
    min-height: 0;
    width: 100%;
    border: 0;
    background: #fff;
}

/* 弹窗被 teleport 到 body，作用域样式够不到它的内部结构 */
:global(.preview-dialog .t-dialog__body) {
    display: flex;
    flex: 1;
    min-height: 0;
    padding: 0;
}

@media (max-width: 1240px) {
    .workspace {
        grid-template-columns: 312px minmax(0, 1fr);
    }
}

@media (max-width: 980px) {
    /* 窄屏改为整页滚动，避免表格被压得只剩几行 */
    .page-shell {
        height: auto;
    }

    .workspace {
        grid-template-columns: 1fr;
        flex: none;
    }

    .list-panel {
        min-height: 520px;
    }

    .tool-rail {
        order: 1;
    }

    .list-panel {
        order: 2;
    }

    .media-table :deep(.t-table) {
        min-width: 1080px;
    }

    .table-wrap {
        overflow-x: auto;
    }
}

@media (max-width: 768px) {
    .header-actions {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-left: auto;
}

.library-pick {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--app-muted);
    font-size: 12px;
}

.pick-select {
    width: 168px;
}

.header-stats {
        width: 100%;
    }

    .stat {
        flex: 1;
    }

    .list-header {
        flex-wrap: wrap;
    }

    .list-meta {
        width: 100%;
    }
}
</style>
