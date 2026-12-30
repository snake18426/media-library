<!--
  手机端控制台分区条。
  控制台的六个分区本来只挂在顶栏「控制台」下拉里，而窄屏会把右侧导航整块收进「···」抽屉，
  于是除了抽屉里那条「控制台」（只到概览）之外没有别的入口。这条横向 tabs 补上切换能力。
  桌面端不出现——那里有下拉和更大的屏幕。
-->
<template>
    <nav class="console-tabs" aria-label="控制台分区">
        <div ref="trackRef" class="tabs-track">
            <NuxtLink
                v-for="item in consoleSections"
                :key="item.to"
                :to="item.to"
                class="console-tab"
                :class="{ 'is-active': isConsoleSectionActive(route.path, item) }"
            >
                <component :is="item.icon" class="tab-icon" />
                <span class="tab-label">{{ item.label }}</span>
            </NuxtLink>
        </div>
    </nav>
</template>

<script setup lang="ts">
const route = useRoute()
const trackRef = ref<HTMLElement | null>(null)

/**
 * 六个分区在 390px 屏上放不下，当前页若在右侧就看不见自己。
 * 把激活项滚到中间；只动横向，避免 scrollIntoView 顺手改掉页面纵向位置。
 */
const centerActive = (): void => {
    const track = trackRef.value
    if (!track) return
    const active = track.querySelector<HTMLElement>('.console-tab.is-active')
    if (!active) return
    const target = active.offsetLeft - (track.clientWidth - active.offsetWidth) / 2
    track.scrollTo({ left: Math.max(0, target) })
}

onMounted(centerActive)
watch(() => route.path, () => void nextTick(centerActive))
</script>

<style scoped>
/* 只在窄屏出现；桌面端保持原来的下拉菜单 */
.console-tabs {
    display: none;
}

@media (max-width: 900px) {
    /* 外层负责吸附和底：不透明底色 + 底边渐隐，滚动时下面滑过的东西不会透出来 */
    .console-tabs {
        position: sticky;
        top: 57px;
        z-index: 30;
        display: block;
        flex: 0 0 auto;
        /* 抵掉 content-row 的 14px 上内边距：吸附时紧贴顶栏，中间不留能透出内容的缝 */
        margin: -14px -14px 0;
        /* 负外边距撑出来的宽度要显式写死，否则 flex 子项的自动最小尺寸会被 chips 撑爆整页 */
        width: calc(100% + 28px);
        min-width: 0;
        padding: 12px 0 6px;
        background: var(--app-bg);
    }

    .console-tabs::after {
        content: '';
        position: absolute;
        top: 100%;
        right: 0;
        left: 0;
        height: 12px;
        background: linear-gradient(var(--app-bg), transparent);
        pointer-events: none;
    }

    /* 内层横向滚动，免得把上面的渐隐一起裁掉 */
    .tabs-track {
        /* 定位祖先设成自己，下面按 offsetLeft 居中激活项才算得准 */
        position: relative;
        display: flex;
        gap: 6px;
        overflow-x: auto;
        padding: 0 14px;
        scrollbar-width: none;
        overscroll-behavior-x: contain;
        -webkit-overflow-scrolling: touch;
    }

    .tabs-track::-webkit-scrollbar {
        display: none;
    }

    .console-tab {
        display: inline-flex;
        align-items: center;
        flex: 0 0 auto;
        gap: 6px;
        min-height: 36px;
        padding: 0 12px;
        border: 1px solid var(--app-line);
        border-radius: 999px;
        background: var(--app-surface-raised);
        color: var(--app-ink-soft);
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        transition: background 160ms ease, color 160ms ease, border-color 160ms ease;
    }

    .console-tab:hover {
        color: var(--app-ink);
    }

    .console-tab.is-active {
        border-color: var(--app-gold-line);
        background: var(--app-gold-soft);
        color: #7a4e0a;
    }

    .tab-icon {
        flex: none;
        font-size: 16px;
    }

    /* 暗色下 gold-soft 本身是深棕，深棕文字会糊在一起，这里换成亮金 */
    :global(:root.dark) .console-tab.is-active {
        color: var(--app-gold);
    }
}

@media (max-width: 380px) {
    /* 极窄屏收一点内边距，尽量多露出一项 */
    .console-tab {
        padding: 0 10px;
        font-size: 12px;
    }
}
</style>
