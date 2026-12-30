<!-- 媒体库：目录、扫描、顺序与定时扫描。 -->
<template>
    <div class="page-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">媒体库</h1>
                <p class="page-subtitle">库目录、扫描与定时任务；顺序决定首页区块与顶栏下拉的先后。</p>
            </div>
        </header>

        <section class="surface-panel settings-content">
            <div class="library-toolbar">
                <span class="library-count-note">{{ libraries.length }} 个库</span>
                <TButton @click="openLibraryDialog()">
                    <template v-slot:icon>
                        <t-icon name="plus" />
                    </template>
                    添加媒体库
                </TButton>
            </div>

            <div ref="listRef" class="library-list" :class="{ 'is-dragging': dragIndex >= 0 }">
                <!-- 落点提示线：拖动时告诉你会插在哪一格 -->
                <span v-if="dragIndex >= 0 && dropLineY !== null" class="drop-line" :style="{ top: `${dropLineY}px` }" />
                <div
                    v-for="(lib, index) in libraries"
                    :key="lib.id"
                    class="library-card"
                    :class="{ 'is-dragging': dragIndex === index }"
                    :style="dragIndex === index ? { transform: `translateY(${dragOffset}px) scale(1.015)` } : undefined"
                >
                    <!-- 拖动把手：按住它上下拖就能换位，松手自动保存（只有这块禁滚动，列表照常滑） -->
                    <button
                        type="button"
                        class="drag-handle"
                        aria-label="按住拖动排序"
                        @pointerdown="onHandleDown($event, index)"
                        @pointermove="onHandleMove"
                        @pointerup="onHandleUp"
                        @pointercancel="onHandleUp"
                    >
                        <DragMoveIcon />
                    </button>
                    <div class="library-main">
                        <div class="library-title">
                            <strong>{{ lib.name }}</strong>
                            <span class="library-count">{{ lib.itemCount || 0 }} 部</span>
                        </div>
                        <span class="library-folder code-text">{{ lib.folder }}</span>
                    </div>
                    <div class="library-actions">
                        <TButton size="small" variant="outline" :loading="scanningId === lib.id" @click="scanLibrary(lib)">扫描</TButton>
                        <TButton size="small" variant="text" @click="organizeLibrary(lib)">整理</TButton>
                        <TButton size="small" variant="text" @click="openLibraryDialog(lib)">编辑</TButton>
                        <TPopconfirm
                            theme="danger"
                            placement="bottom-right"
                            :confirm-btn="{ content: '删除', theme: 'danger' }"
                            :cancel-btn="{ content: '取消' }"
                            content="删除后这个库的索引会清空，磁盘上的视频文件不受影响。"
                            @confirm="deleteLibrary(lib)"
                        >
                            <TButton size="small" variant="text" theme="danger">删除</TButton>
                        </TPopconfirm>
                    </div>
                    <!-- 手机：三个操作收进「···」，把横向空间还给库名 -->
                    <TDropdown trigger="click" placement="bottom-right">
                        <TButton variant="outline" shape="square" class="library-more" aria-label="更多操作">
                            <template #icon>
                                <EllipsisIcon />
                            </template>
                        </TButton>
                        <template #dropdown>
                            <TDropdownItem :disabled="scanningId === lib.id" @click="scanLibrary(lib)">扫描</TDropdownItem>
                            <TDropdownItem @click="organizeLibrary(lib)">整理</TDropdownItem>
                            <TDropdownItem @click="openLibraryDialog(lib)">编辑</TDropdownItem>
                            <TDropdownItem theme="error" @click="removeLibrary(lib)">删除</TDropdownItem>
                        </template>
                    </TDropdown>
                </div>
                <div v-if="!libraries.length" class="empty-state">
                    <strong>还没有媒体库</strong>
                    <p>点击右上角「添加媒体库」，填入目录即可开始。</p>
                </div>
            </div>

            <!-- 定时扫描：每天固定时间跑一次增量扫描，任务进顶栏任务面板 -->
            <section class="auto-scan-card">
                <div class="auto-scan-head">
                    <div>
                        <h3>定时扫描</h3>
                        <p>每天固定时间自动扫一次库，只处理有变化的文件；结果进顶栏「任务」面板。</p>
                    </div>
                    <TSwitch v-model="autoScan.enabled" @change="scheduleSave" />
                </div>
                <div v-if="autoScan.enabled" class="auto-scan-body">
                    <div class="auto-field">
                        <span>触发时间</span>
                        <TTimePicker v-model="autoScan.time" format="HH:mm" placeholder="03:30" class="time-picker" @change="scheduleSave" />
                    </div>
                    <div class="auto-field">
                        <span>扫描范围</span>
                        <TSelect v-model="autoScan.libraryIds" multiple clearable placeholder="全部媒体库" class="scan-select" @change="scheduleSave">
                            <TOption v-for="lib in libraries" :key="lib.id" :value="lib.id" :label="lib.name" />
                        </TSelect>
                    </div>
                    <p class="auto-hint">不选库 = 扫描全部库；正在执行其他任务时会跳过本次。</p>
                </div>
            </section>

            <ClientOnly>
                <TDialog
                    v-model:visible="libraryDialog"
                    :header="editingLibraryId ? '编辑媒体库' : '添加媒体库'"
                    width="520"
                    :confirm-btn="'保存'"
                    :confirm-btn-loading="librarySaving"
                    @confirm="saveLibrary"
                >
                    <!-- 弹窗会被 teleport 到 body，页面的 scoped 样式不生效，说明文字用内联样式 -->
                    <p style="margin: -6px 0 16px; color: #6b7280; font-size: 12px; line-height: 1.6">扫描会从目录往下找视频文件；有码 / 无码按番号逐部自动判断，不用手选。</p>
                    <TForm :label-width="80">
                        <TFormItem label="名称">
                            <TInput v-model="libraryForm.name" placeholder="例如：无码影片" />
                        </TFormItem>
                        <TFormItem label="目录">
                            <!-- 弹窗内 scoped 样式不生效，布局用内联 -->
                            <div style="display: flex; gap: 8px; width: 100%">
                                <TInput v-model="libraryForm.folder" placeholder="D:/Media/Movies" style="flex: 1" />
                                <TButton variant="outline" @click="dirPickerVisible = true">浏览…</TButton>
                            </div>
                        </TFormItem>
                        <TFormItem label="显示方式">
                            <!-- 弹窗内 scoped 样式不生效，这里用内联：下拉与说明竖排，避免说明被挤到框外 -->
                            <div style="display: flex; flex-direction: column; gap: 6px; width: 100%">
                                <TSelect v-model="libraryForm.displayMode" style="width: 220px">
                                    <TOption value="poster" label="竖版封面" />
                                    <TOption value="fanart" label="横版背景图" />
                                </TSelect>
                                <span style="color: var(--app-muted); font-size: 11px; line-height: 1.5">
                                        进入这个库时的默认卡片样式，进库后仍可临时切换
                                    </span>
                            </div>
                        </TFormItem>
                        <TFormItem label="默认排序">
                            <div style="display: flex; gap: 8px; width: 100%">
                                <TSelect v-model="libraryForm.defaultSort" style="flex: 1">
                                    <TOption value="code" label="番号" />
                                    <TOption value="releaseDate" label="发行日期" />
                                    <TOption value="title" label="片名" />
                                    <TOption value="runtime" label="时长" />
                                    <TOption value="actors" label="演员" />
                                    <TOption value="director" label="导演" />
                                    <TOption value="series" label="系列" />
                                    <TOption value="studio" label="发行商" />
                                    <TOption value="maker" label="制作商" />
                                </TSelect>
                                <TSelect v-model="libraryForm.defaultOrder" style="width: 96px">
                                    <TOption value="desc" label="倒序" />
                                    <TOption value="asc" label="正序" />
                                </TSelect>
                            </div>
                        </TFormItem>
                    </TForm>
                </TDialog>
            </ClientOnly>

            <!-- 目录选择器内部是 TDialog，SSR 下只会渲染出空占位，包一层 ClientOnly 避免 hydration 报错 -->
            <ClientOnly>
                <DirectoryPicker v-model:visible="dirPickerVisible" :initial-path="libraryForm.folder" @select="onPickDirectory" />
            </ClientOnly>
        </section>
    </div>
</template>

<script setup lang="ts">
import type { FetchOptions } from 'nuxt/app'
import { DragMoveIcon, EllipsisIcon } from 'tdesign-icons-vue-next'
// common/ 下的组件自动名是 CommonDirectoryPicker，这里显式导入，模板里就能叫 DirectoryPicker
import DirectoryPicker from '../../components/common/DirectoryPicker.vue'

useHead({ title: '媒体库' })

const request = useRequestFetch()
const libraries = ref<Library[]>([])
const listRef = ref<HTMLElement | null>(null)
const libraryDialog = ref(false)
const editingLibraryId = ref<number | null>(null)
const ordering = ref(false)
const scanningId = ref<number | null>(null)
const dirPickerVisible = ref(false)
const librarySaving = ref(false)
const autoScan = ref<{ enabled: boolean; time: string; libraryIds: number[] }>({ enabled: false, time: '03:30', libraryIds: [] })

const libraryForm = ref<{
    name: string
    folder: string
    displayMode: Library['displayMode']
    defaultSort: string
    defaultOrder: Library['defaultOrder']
}>({ name: '', folder: '', displayMode: 'poster', defaultSort: 'code', defaultOrder: 'desc' })

const loadLibraries = async (): Promise<void> => {
    try {
        const res = (await request('/api/libraries')) as { list?: Library[] }
        libraries.value = res.list || []
    } catch {
        libraries.value = []
    }
}

const loadAutoScan = async (): Promise<void> => {
    try {
        const res = (await request('/api/settings/library')) as { autoScanSettings?: typeof autoScan.value }
        if (res.autoScanSettings) autoScan.value = { ...autoScan.value, ...res.autoScanSettings }
    } catch {
        /* 读不到就保持默认 */
    }
}

/** 只提交定时扫描这一段：媒体库分区接口按字段合并，不会动其它配置 */
const saveAutoScan = async (): Promise<void> => {
    try {
        await $fetch('/api/settings/library', { method: 'POST', body: { autoScanSettings: autoScan.value } } as FetchOptions)
    } catch (err) {
        MessagePlugin.error(toErrorMessage(err, '保存失败'))
    }
}

/** 时间选择器和多选会连着触发，攒一下再发 */
let saveTimer: ReturnType<typeof setTimeout> | null = null
const scheduleSave = (): void => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void saveAutoScan(), 400)
}

await loadLibraries()
await loadAutoScan()

const onPickDirectory = (picked: string): void => {
    libraryForm.value.folder = picked
}

/* ---------- 排序：拖着走，松手才落位并写库 ---------- */
/** 正在拖的是哪一张，-1 表示没在拖 */
const dragIndex = ref(-1)
/** 拖动中卡片跟手的位移 */
const dragOffset = ref(0)
/** 落点提示线在列表里的 y 坐标 */
const dropLineY = ref<number | null>(null)
/** 松手后要插入的位置（原数组坐标系） */
const dropTarget = ref(-1)

/** 把 from 挪到 to：splice 保证引用不变，卡片不会整块重渲染 */
const moveItem = (from: number, to: number): void => {
    if (from === to || from < 0 || to < 0) return
    const [moved] = libraries.value.splice(from, 1)
    libraries.value.splice(to, 0, moved)
}

/**
 * 顺序写回；失败就拉回服务端顺序，别让界面和库里不一致。
 * 串行化：拖完紧接着点箭头时，两个请求并发会乱序落盘，所以排队发，只发最后那次的顺序。
 */
let orderSaving = false
let orderDirty = false

const persistOrder = async (): Promise<void> => {
    if (orderSaving) {
        orderDirty = true
        return
    }
    orderSaving = true
    ordering.value = true
    try {
        const res = await httpPost('/api/libraries/reorder', { ids: libraries.value.map((lib) => lib.id) })
        if (res.error) {
            MessagePlugin.error(res.msg || '顺序保存失败')
            await loadLibraries()
            return
        }
    } finally {
        orderSaving = false
        ordering.value = false
        if (orderDirty) {
            orderDirty = false
            void persistOrder()
        }
    }
}

/**
 * 拖动排序：把手 + pointer 事件，桌面和手机同一套。
 * 不用原生 HTML5 拖拽——触屏上不工作，还得另写一套。
 * touch-action: none 只加在把手上，列表本身照常滚动。
 *
 * 拖动过程中只在视觉上动：卡片跟手位移、列表里画一条落点线，
 * 松手才真正 splice + 写库。这样中途不会有 DOM 重排抖动，也不怕大跨度换位。
 */
let handleDragging = false
let startY = 0

const onHandleDown = (event: PointerEvent, index: number): void => {
    // 保存中也能接着拖：persistOrder 会排队，只落最后一次的顺序
    handleDragging = true
    dragIndex.value = index
    startY = event.clientY
    dragOffset.value = 0
    dropLineY.value = null
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

/**
 * 跟手位移 + 算落点：落在哪张卡片的上半就插在它前面，下半就插在后面。
 * 算的时候要跳过被拖的那张——它带了 translate，rect 一直贴着指针，
 * 不排除的话永远命中自己，落点永远是原位。
 */
const onHandleMove = (event: PointerEvent): void => {
    if (!handleDragging || dragIndex.value < 0) return
    dragOffset.value = event.clientY - startY

    const list = listRef.value
    if (!list) return
    const listTop = list.getBoundingClientRect().top
    const cards = [...list.querySelectorAll<HTMLElement>('.library-card')]
    const others = cards.map((card, index) => ({ card, index })).filter(({ index }) => index !== dragIndex.value)
    if (!others.length) return

    const y = event.clientY
    // 优先找指针正落在哪张卡片上；落在空隙里就取中心最近的那张
    let hit = others.find(({ card }) => {
        const rect = card.getBoundingClientRect()
        return y >= rect.top && y <= rect.bottom
    })
    if (!hit) {
        hit = others.reduce((best, current) => {
            const bestRect = best.card.getBoundingClientRect()
            const currentRect = current.card.getBoundingClientRect()
            return Math.abs(y - (currentRect.top + currentRect.height / 2)) < Math.abs(y - (bestRect.top + bestRect.height / 2)) ? current : best
        })
    }

    const rect = hit.card.getBoundingClientRect()
    const after = y >= rect.top + rect.height / 2
    dropTarget.value = hit.index + (after ? 1 : 0)
    dropLineY.value = (after ? rect.bottom : rect.top) - listTop
}

const onHandleUp = (): void => {
    if (!handleDragging) return
    handleDragging = false
    const from = dragIndex.value
    const insertAt = dropTarget.value
    dragIndex.value = -1
    dragOffset.value = 0
    dropLineY.value = null
    dropTarget.value = -1
    if (from < 0 || insertAt < 0) return
    // 落点是在原数组里的插入位，移除自己后目标索引要往前挪一格
    const to = insertAt > from ? insertAt - 1 : insertAt
    if (to === from) return
    moveItem(from, to)
    void persistOrder()
}

/** 整理这个库：源目录与归档目录都是它自己 */
const organizeLibrary = (lib: Library): void => {
    void navigateTo(`/organize?libraryId=${lib.id}`)
}

const openLibraryDialog = (lib?: Library): void => {
    editingLibraryId.value = lib?.id ?? null
    libraryForm.value = lib
        ? {
            name: lib.name,
            folder: lib.folder,
            displayMode: lib.displayMode || 'poster',
            defaultSort: lib.defaultSort || 'code',
            defaultOrder: lib.defaultOrder || 'desc'
        }
        : { name: '', folder: '', displayMode: 'poster', defaultSort: 'code', defaultOrder: 'desc' }
    libraryDialog.value = true
}

const saveLibrary = async (): Promise<void> => {
    const name = libraryForm.value.name.trim()
    const folder = libraryForm.value.folder.trim()
    if (!name || !folder) {
        MessagePlugin.warning('请填写名称和目录')
        return
    }
    librarySaving.value = true
    try {
        // 库类型已废弃：库是通用的，里面可有码无码混放
        const body = { ...libraryForm.value, name, folder }
        if (editingLibraryId.value) await $fetch('/api/libraries/update', { method: 'POST', body: { ...body, id: editingLibraryId.value } } as FetchOptions)
        else await $fetch('/api/libraries', { method: 'POST', body } as FetchOptions)
        libraryDialog.value = false
        await loadLibraries()
        await MessagePlugin.success('媒体库已保存')
    } catch (err) {
        MessagePlugin.error(toErrorMessage(err, '保存失败'))
    } finally {
        librarySaving.value = false
    }
}

/** 真正落库的删除：桌面行的 Popconfirm 与移动端菜单的弹窗都走它 */
const deleteLibrary = async (lib: Library): Promise<void> => {
    try {
        await $fetch('/api/libraries/delete', { method: 'POST', body: { id: lib.id } } as FetchOptions)
        await loadLibraries()
        await MessagePlugin.success('媒体库已删除')
    } catch (err) {
        MessagePlugin.error(toErrorMessage(err, '删除失败'))
    }
}

/** 移动端的「···」菜单里没法挂 Popconfirm，用弹窗做同样的二次确认 */
const removeLibrary = async (lib: Library): Promise<void> => {
    const ok = await confirmDialog('删除媒体库', `确定删除「${lib.name}」？索引会一并清除，磁盘上的视频文件不受影响。`, '删除')
    if (ok) await deleteLibrary(lib)
}

const scanLibrary = async (lib: Library): Promise<void> => {
    scanningId.value = lib.id
    try {
        await $fetch(`/api/movie/scan?libraryId=${lib.id}`, { method: 'GET' })
        await MessagePlugin.success(`已开始扫描「${lib.name}」`)
        useListRevision().value += 1
        setTimeout(() => void loadLibraries(), 8000)
    } catch (err) {
        MessagePlugin.error(toErrorMessage(err, '扫描失败'))
    } finally {
        scanningId.value = null
    }
}
</script>

<style scoped>
.library-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 16px 0 12px;
}

.library-count-note {
    color: var(--app-faint);
    font-size: 12px;
}

.library-list {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.library-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 16px;
    border: 1px solid var(--app-line);
    border-radius: 12px;
    background: var(--app-surface-raised);
    transition: border-color 160ms ease, box-shadow 160ms ease;
}

/* 拖动中的那张：浮起来、跟手走，别的卡片让开视线 */
.library-card.is-dragging {
    z-index: 3;
    border-color: var(--app-gold-line);
    box-shadow: var(--app-shadow-lg, 0 18px 40px -20px rgb(10 15 18 / 45%));
    /* 拖拽时不能有过渡，否则跟手会滞后一截 */
    transition: none;
}

/* 落点提示线：一条金线插在两格之间，比看卡片颜色直观 */
.drop-line {
    position: absolute;
    right: 0;
    left: 0;
    z-index: 4;
    height: 2px;
    border-radius: 2px;
    background: var(--app-gold);
    box-shadow: 0 0 0 3px var(--app-gold-soft);
    pointer-events: none;
    transform: translateY(-1px);
}

/* 拖动把手：桌面和手机都靠它排序 */
.drag-handle {
    display: grid;
    flex: none;
    width: 26px;
    height: 44px;
    margin-right: 4px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--app-faint);
    cursor: grab;
    place-items: center;
    /* 只有把手上禁用滚动，列表本身还能正常滑 */
    touch-action: none;
    transition: color 160ms ease;
}

.drag-handle:hover {
    color: var(--app-muted);
}

.library-card.is-dragging .drag-handle {
    cursor: grabbing;
    color: var(--app-ink);
}

.library-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
}

.library-title {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    min-width: 0;
}

/* 库名一行说完，长名字省略，不拆成「日韩有/码」 */
.library-title strong {
    overflow: hidden;
    color: var(--app-ink);
    font-size: 14px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.library-count {
    flex: none;
    color: var(--app-faint);
    font-size: 11px;
    white-space: nowrap;
}

.library-folder {
    overflow: hidden;
    color: var(--app-muted);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.library-actions {
    display: flex;
    flex: 0 0 auto;
    gap: 6px;
}

/* 「···」只在手机上出现 */
:deep(.library-more) {
    display: none;
}

.auto-scan-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin-top: 22px;
    padding: 16px 18px;
    border: 1px solid var(--app-line);
    border-radius: 12px;
    background: linear-gradient(180deg, var(--app-surface), var(--app-surface-soft));
}

.auto-scan-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
}

.auto-scan-head h3 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 15px;
}

.auto-scan-head p {
    margin: 4px 0 0;
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.6;
}

.auto-scan-body {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    padding-top: 12px;
    border-top: 1px dashed var(--app-line);
}

.auto-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.auto-field > span {
    color: var(--app-muted);
    font-size: 11px;
    font-weight: 600;
}

.auto-hint {
    flex: 1 1 100%;
    margin: 0;
    color: var(--app-faint);
    font-size: 11px;
}

.time-picker {
    width: 140px;
}

.scan-select {
    width: 260px;
}

.settings-actions {
    display: flex;
    align-items: center;
    gap: 14px;
}

/* 手机：三个操作收进「···」，上下箭头让位给拖动把手 */
@media (max-width: 720px) {
    .drag-handle {
        width: 34px;
        margin-right: -2px;
    }

    .drag-handle:active {
        color: var(--app-ink);
    }

    .library-actions {
        display: none;
    }

    :deep(.library-more) {
        display: inline-flex;
        flex: none;
    }
}

.section-head {
    margin-bottom: 20px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--app-line);
}

.section-head h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.015em;
}

.section-head p {
    max-width: 70ch;
    margin: 5px 0 0;
    color: var(--app-muted);
    font-size: 13px;
}

.section-head code {
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--app-surface-soft);
    font-family: var(--font-mono);
    font-size: 11px;
}

.section-head--sub {
    margin-top: 26px;
    padding-top: 20px;
    border-top: 1px solid var(--app-line);
}

.section-head--split {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
}
</style>
