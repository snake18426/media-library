<!-- 媒体库（单个）：/library/:id，按库过滤并只扫描本库。 -->
<template>
    <LibraryBrowser
        :library-id="libraryId"
        :library-name="libraryName"
        :display-mode="displayMode"
        :default-sort="defaultSort"
        :default-order="defaultOrder"
        :initial-search="searchKey"
        :initial-search-type="searchType"
    />
</template>

<script setup lang="ts">
import LibraryBrowser from '../../components/library/LibraryBrowser.vue'

definePageMeta({
    keepalive: true
})

const route = useRoute()
const libraryId = computed(() => Number(route.params.id) || 0)

/*
 * 从影片页点标签跳过来时带 searchType / searchKey（?searchType=genres&searchKey=剧情）。
 * 走列表页的精确筛选，而不是全局搜索的模糊匹配。
 */
const searchKey = computed(() => String(route.query.searchKey || route.query.q || '').trim())
const searchType = computed(() => String(route.query.searchType || '').trim())

/*
 * 库名与展示方式都在服务端取好：
 * 若等 mounted 再取，首屏会先按竖版封面渲染，拿到设置后再跳成横版，明显闪一下。
 */
const { data } = await useFetch<{ list: Library[] }>('/api/libraries')
const library = computed(() => data.value?.list?.find((item) => item.id === libraryId.value) || null)
const libraryName = computed(() => library.value?.name || '')
const displayMode = computed(() => library.value?.displayMode || 'poster')
const defaultSort = computed(() => library.value?.defaultSort || 'code')
const defaultOrder = computed(() => library.value?.defaultOrder || 'desc')

useHead({
    title: () => (libraryName.value ? `${libraryName.value} · 媒体库` : '媒体库')
})
</script>
