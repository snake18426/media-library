<!-- 媒体库筛选栏：类型、搜索字段、排序字段与排序方向。 -->
<template>
    <div class="filter-bar">
        <div class="filter-controls">
            <!-- 搜索：类型收进输入框左侧，与输入框连成一体，不再单独占一个控件 -->
            <div class="filter-row is-search">
                <div class="search-combo">
                    <TDropdown :options="searchTypeOptions" trigger="click" @click="onSearchTypeSelect">
                        <button type="button" class="search-type-trigger" :title="`搜索范围：${searchTypeLabel}`">
                            {{ searchTypeLabel }}
                            <ChevronDownIcon />
                        </button>
                    </TDropdown>
                    <TInput v-model="requestParams.searchKey" class="field-search" placeholder="搜索片名、番号、演员…" clearable @enter="onSearch" @change="onSearch">
                        <template #suffixIcon>
                            <SearchIcon />
                        </template>
                    </TInput>
                </div>
            </div>

            <span class="filter-divider" />

            <!-- 排序一组：字段 + 方向 -->
            <div class="filter-row is-sort">
                <TSelect v-model="requestParams.sort" class="field-sort" @change="onSortModeChange">
                    <TOption value="releaseDate" label="发行日期" />
                    <TOption value="code" label="番号" />
                    <TOption value="title" label="片名" />
                    <TOption value="runtime" label="时长" />
                    <TOption value="actors" label="演员" />
                    <TOption value="director" label="导演" />
                    <TOption value="series" label="系列" />
                    <TOption value="studio" label="发行商" />
                    <TOption value="maker" label="制作商" />
                </TSelect>

                <TSelect v-model="requestParams.order" class="field-order" @change="onSortOrderChange">
                    <TOption value="desc" label="倒序" />
                    <TOption value="asc" label="正序" />
                </TSelect>

                <!-- 只看收藏：与展示方式同组，紧挨在竖版/横版前面 -->
                <button type="button" class="fav-toggle" :class="{ 'is-active': requestParams.favorite === '1' }" @click="onFavoriteToggle">
                    <HeartIcon />
                    <span class="view-label">{{ requestParams.favorite === '1' ? '显示全部影片' : '只看收藏' }}</span>
                </button>

                <!-- 展示方式：海报（竖版）/ 背景图（横版），与排序同一行 -->
                <div v-if="props.showViewSwitch" class="view-switch" role="group" aria-label="卡片展示方式">
                    <button type="button" :class="{ 'is-active': view === 'poster' }" title="以封面海报展示" @click="view = 'poster'">
                        <PanoramaVerticalIcon />
                        <span class="view-label">竖版</span>
                    </button>
                    <button type="button" :class="{ 'is-active': view === 'fanart' }" title="以背景图展示" @click="view = 'fanart'">
                        <PanoramaHorizontalIcon />
                        <span class="view-label">横版</span>
                    </button>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { ChevronDownIcon, HeartIcon, PanoramaHorizontalIcon, PanoramaVerticalIcon, SearchIcon } from 'tdesign-icons-vue-next'

// 注意：选项 value 是 API 枚举（英文），label 是用户可见文案（中文）
interface MovieQuery {
    /** UI 不再切换，但列表接口需要它来合并两个桶，由调用方固定传入 */
    type?: string
    searchType: string
    searchKey: string
    favorite: string
    sort: string
    order: string
    page: number
    pageSize: number
}

const props = withDefaults(defineProps<{ showViewSwitch?: boolean }>(), { showViewSwitch: true })

const requestParams = defineModel<MovieQuery>('query', { required: true })
/** 卡片展示方式：poster = 竖版海报，fanart = 横版背景图 */
const view = defineModel<'poster' | 'fanart'>('view', { required: true })

// 搜索范围选项：value 是 API 枚举，content 是下拉显示文案
const searchTypeOptions = [
    { content: '全部', value: 'all' },
    { content: '番号', value: 'code' },
    { content: '片名', value: 'title' },
    { content: '文件名', value: 'fileName' },
    { content: '演员', value: 'actors' },
    { content: '类别', value: 'genres' },
    { content: '导演', value: 'director' },
    { content: '系列', value: 'series' },
    { content: '发行商', value: 'studio' },
    { content: '制作商', value: 'maker' }
]
const searchTypeLabel = computed(() => searchTypeOptions.find((item) => item.value === requestParams.value.searchType)?.content || '全部')

// 筛选条件变化后都要回到第一页，否则会停留在旧页码看到空列表
const resetPage = () => {
    requestParams.value.page = 1
}

/** 只看收藏：与展示方式同组 */
const onFavoriteToggle = (): void => {
    requestParams.value.favorite = requestParams.value.favorite === '1' ? '' : '1'
    resetPage()
}
/** TDropdown 回调给的是选项对象，取 value 写回搜索范围 */
const onSearchTypeSelect = (item: { value?: string | number }): void => {
    if (item.value === undefined) return
    requestParams.value.searchType = String(item.value)
    resetPage()
}
const onSearch = async (value: string) => {
    requestParams.value.searchKey = value
    resetPage()
}
const onSortModeChange = async (value: string) => {
    requestParams.value.sort = value
    resetPage()
}
const onSortOrderChange = async (value: string) => {
    requestParams.value.order = value
    resetPage()
}
</script>

<style scoped lang="less">
.filter-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 62px;
}

.filter-controls {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

/* 桌面端两组控件横向排开；窄屏时每组各占一行 */
.filter-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

/* 搜索行给足基础宽度，否则 flex 只按内容撑开、输入框被压到 150px 左右 */
.filter-row.is-search {
    flex: 1 1 320px;
}

/* 搜索组合：类型下拉与输入框连成一体，共用一条边框 */
.search-combo {
    display: flex;
    flex: 1 1 auto;
    align-items: stretch;
    min-width: 0;
    max-width: 420px;
}

.search-type-trigger {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 58px;
    padding: 0 8px;
    border: 1px solid var(--app-line);
    border-right: 0;
    border-radius: 9px 0 0 9px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 12px;
    white-space: nowrap;
    cursor: pointer;
    transition: color 160ms ease, background 160ms ease;
}

.search-type-trigger:hover {
    color: var(--app-gold);
    background: var(--app-surface-raised);
}

.search-type-trigger:focus-visible {
    outline: 2px solid var(--app-gold);
    outline-offset: -2px;
    z-index: 1;
}

.search-type-trigger svg {
    font-size: 12px;
}

.search-combo .field-search {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
}

/* TInput 左框与类型按钮衔接，去掉自身左边框避免双线 */
.search-combo .field-search :deep(.t-input) {
    border-radius: 0 9px 9px 0;
}

.field-sort {
    width: 132px;
}

.field-order {
    width: 92px;
}

.filter-divider {
    width: 1px;
    height: 20px;
    margin: 0 3px;
    background: var(--app-line);
}

/* 只看收藏：与展示方式同款的图标按钮，激活时用金色区分 */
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

.fav-toggle:focus-visible {
    outline: 2px solid var(--app-gold);
    outline-offset: 2px;
}

/* 竖版 / 横版切换：分段按钮 */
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

.view-switch button svg {
    font-size: 14px;
}

.view-switch button.is-active {
    background: var(--app-surface-raised);
    color: var(--app-ink);
    box-shadow: 0 1px 2px rgb(20 26 29 / 10%);
}

.filter-controls :deep(.t-input),
.filter-controls :deep(.t-select) {
    border-radius: 9px;
}

@media (max-width: 800px) {
    .filter-row {
        flex: 1 1 100%;
    }
}

@media (max-width: 750px) {
    .filter-bar {
        padding-bottom: 12px;
    }
    .filter-controls {
        flex-wrap: wrap;
    }
}

@media (max-width: 560px) {
    /* 第一行：搜索组合铺满；第二行：排序字段 + 排序方式 + 收藏 + 展示方式 */
    .filter-row {
        display: grid;
        width: 100%;
        gap: 8px;
    }

    .filter-row.is-search {
        grid-template-columns: minmax(0, 1fr);
    }

    .filter-row.is-sort {
        grid-template-columns: minmax(0, 1fr) 80px auto auto;
    }

    .field-search,
    .field-sort,
    .field-order {
        width: auto;
        min-width: 0;
    }

    .filter-divider {
        display: none;
    }

    /* 窄屏只留图标，给排序两个下拉腾出宽度 */
    .view-label {
        display: none;
    }

    .view-switch button {
        padding: 6px 9px;
    }

    .fav-toggle {
        min-height: 32px;
        padding: 6px 9px;
    }
}
</style>
