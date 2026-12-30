<!-- 刮削设置的子页：数据源 / 采集 / 多源抓取 / 重命名 / 封面处理。 -->
<template>
    <SystemSettingsPage :section="sectionKey" />
</template>

<script setup lang="ts">
const route = useRoute()
const SUB_SECTIONS = ['sources', 'collect', 'multi', 'rename', 'covers']
const sectionKey = computed(() => String(route.params.section || ''))

if (!SUB_SECTIONS.includes(sectionKey.value)) {
    await navigateTo('/system/scrape', { replace: true })
}

const TITLES: Record<string, string> = {
    sources: '刮削设置 · 数据源',
    collect: '刮削设置 · 采集选项',
    multi: '刮削设置 · 多源抓取',
    rename: '刮削设置 · 重命名',
    covers: '刮削设置 · 封面处理'
}
useHead({ title: () => TITLES[sectionKey.value] || '刮削设置' })
</script>
