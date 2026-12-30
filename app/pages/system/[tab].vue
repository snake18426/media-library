<!-- 系统设置（媒体库 / 播放 / 外观）：刮削那组已迁到 /system/scrape/*。 -->
<template>
    <SystemSettingsPage :section="tab" />
</template>

<script setup lang="ts">
const route = useRoute()
const tab = computed(() => String(route.params.tab || ''))

// 老地址兼容：/system/sources 这类跳到新位置，书签不会失效
const LEGACY_SCRAPE = ['scrape', 'sources', 'collect', 'multi', 'rename', 'covers']
if (LEGACY_SCRAPE.includes(tab.value)) {
    await navigateTo(tab.value === 'scrape' ? '/system/scrape' : `/system/scrape/${tab.value}`, { replace: true })
}

useHead({ title: () => '设置' })
</script>
