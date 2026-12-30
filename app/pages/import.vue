<!-- 导入向导已合并进「视频整理」：保留旧路由做跳转，避免书签 404。 -->
<template>
    <div class="page-shell">
        <div class="surface-panel redirect-note">
            <strong>导入向导已合并到「视频整理」</strong>
            <p>扫描、勾选、刮削都在同一个工作台里完成，正在跳转…</p>
        </div>
    </div>
</template>

<script setup lang="ts">
useHead({ title: '视频整理' })

onMounted(() => {
    void navigateTo('/organize', { replace: true })
})
</script>

<style scoped>
.redirect-note {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 40px 24px;
    color: var(--app-muted);
    text-align: center;
}

.redirect-note strong {
    color: var(--app-ink);
    font-size: 15px;
}

.redirect-note p {
    margin: 0;
    font-size: 12px;
}
</style>
