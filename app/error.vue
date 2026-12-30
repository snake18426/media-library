<!-- Nuxt 错误页：根据错误类型展示提示，并提供返回工作台入口。 -->
<template>
    <div class="error-page">
        <div class="error-brand">
            <span class="brand-mark" aria-hidden="true">
                <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18.5 3H29.5L33.5 11H14.5L18.5 3Z" fill="currentColor" opacity="0.26" />
                    <rect x="7" y="11" width="34" height="27" rx="7" stroke="currentColor" stroke-width="2.6" />
                    <rect x="12" y="14.5" width="5" height="3.2" rx="1.2" fill="currentColor" opacity="0.55" />
                    <rect x="19" y="14.5" width="5" height="3.2" rx="1.2" fill="currentColor" opacity="0.55" />
                    <path d="M20 21L31 27L20 33Z" fill="currentColor" />
                    <path d="M13 42H35" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity="0.5" />
                </svg>
            </span>
            <span>媒体库 <small>MEDIA LIBRARY</small></span>
        </div>

        <main class="error-card">
            <span class="error-code">{{ isNotFound ? '404' : 'ERROR' }}</span>
            <h1>{{ isNotFound ? '这个页面不在资料柜里。' : '页面加载失败。' }}</h1>
            <p>{{ isNotFound ? '地址可能已被移动或删除。回到工作台继续整理影片。' : '可以返回工作台重试；如果问题持续，查看服务端日志。' }}</p>
            <div class="error-actions">
                <TButton theme="primary" @click="goHome">返回工作台</TButton>
                <TButton variant="outline" @click="goBack">返回上一页</TButton>
            </div>
        </main>

        <footer class="error-foot">媒体库 · 本地媒体归档工作台</footer>
    </div>
</template>

<script setup lang="ts">
const props = defineProps<{
    error?: {
        statusCode?: number
        message?: string | null
    }
}>()

const isNotFound = computed(() => props.error?.statusCode === 404 || props.error?.message === '404')

const goHome = async () => {
    await clearError()
    await navigateTo('/', { replace: true })
}
const goBack = async () => {
    await clearError()
    await useRouter().back()
}
</script>

<style scoped>
.error-page {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    padding: 36px 24px;
    background: radial-gradient(circle at 18% 12%, rgb(183 121 31 / 18%), transparent 30%), linear-gradient(145deg, #151c20 0%, #0f1417 70%, #171f22 100%);
    color: #f3f4f0;
}

.error-brand {
    position: absolute;
    top: 30px;
    left: 36px;
    display: flex;
    align-items: center;
    gap: 10px;
    color: rgb(243 244 240 / 78%);
    font-family: var(--font-display);
    font-size: 14px;
    font-weight: 600;
}

.error-brand small {
    display: block;
    color: rgb(243 244 240 / 32%);
    font-family: var(--font-mono);
    font-size: 11px;
    letter-spacing: 0.14em;
}

.brand-mark {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 10px;
    background: rgb(255 255 255 / 6%);
    color: #e6b567;
}

.brand-mark svg {
    width: 23px;
    height: 23px;
    display: block;
}

.error-card {
    max-width: 540px;
    text-align: center;
}

.error-code {
    color: var(--app-gold);
    font-family: var(--font-mono);
    font-size: 13px;
    letter-spacing: 0.2em;
}

.error-card h1 {
    margin: 14px 0 0;
    font-family: var(--font-display);
    font-size: clamp(30px, 4vw, 46px);
    font-weight: 500;
    letter-spacing: -0.03em;
    line-height: 1.15;
}

.error-card p {
    max-width: 44ch;
    margin: 16px auto 26px;
    color: rgb(243 244 240 / 52%);
    font-size: 13px;
    line-height: 1.8;
}

.error-actions {
    display: flex;
    gap: 10px;
    justify-content: center;
}

.error-actions :deep(.t-button--theme-primary) {
    border-color: #f3f4f0;
    background: #f3f4f0;
    color: #141a1d;
}

.error-actions :deep(.t-button--variant-outline) {
    border-color: rgb(255 255 255 / 22%);
    background: transparent;
    color: #f3f4f0;
}

.error-actions :deep(.t-button--variant-outline:hover) {
    border-color: rgb(255 255 255 / 40%);
    background: rgb(255 255 255 / 8%);
    color: #fff;
}

.error-foot {
    position: absolute;
    bottom: 26px;
    color: rgb(243 244 240 / 26%);
    font-size: 11px;
}
</style>
