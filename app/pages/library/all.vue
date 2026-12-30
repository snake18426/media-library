<!-- 全部影片：不区分库的统一网格，支持从总览页 / 影片页标签带筛选条件进来。 -->
<template>
    <LibraryBrowser
        :initial-search="initialSearch"
        :initial-search-type="initialSearchType"
        :initial-tag-id="initialTagId"
        :initial-tag-name="initialTagName"
        fixed-layout="fanart"
    />
</template>

<script setup lang="ts">
import LibraryBrowser from '../../components/library/LibraryBrowser.vue'

definePageMeta({
})

const route = useRoute()

/*
 * 两种入口：
 *  - 总览页搜索：?q=关键词（走「全部」字段）
 *  - 影片页点标签：?searchType=genres&searchKey=剧情（走精确字段）
 */
const initialSearch = computed(() => {
    const value = route.query.searchKey ?? route.query.q
    return typeof value === 'string' ? value.trim() : ''
})
const initialSearchType = computed(() => (typeof route.query.searchType === 'string' ? route.query.searchType : ''))

/** 标签页点进来：?tagId=12&tagName=剧情 */
const initialTagId = computed(() => Number(route.query.tagId) || 0)
const initialTagName = computed(() => (typeof route.query.tagName === 'string' ? route.query.tagName : ''))

useHead({
    title: () => (initialTagName.value ? `标签：${initialTagName.value}` : initialSearch.value ? `搜索：${initialSearch.value}` : '全部影片')
})
</script>
