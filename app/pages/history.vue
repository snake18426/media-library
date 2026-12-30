<!-- 历史：继续观看的完整列表，按最近播放时间倒序。 -->
<template>
    <div class="page-shell history-shell">
        <header class="page-header">
            <div class="history-heading">
                <h1 class="page-title">播放历史 <span class="history-count">{{ list.length }} 部</span></h1>
                <p class="page-subtitle">最近看过还没看完的影片，点一下从上次的位置继续。</p>
            </div>
            <TPopconfirm
                v-if="list.length"
                theme="danger"
                placement="bottom-right"
                :confirm-btn="{ content: '清除', theme: 'danger' }"
                :cancel-btn="{ content: '取消' }"
                content="清空后所有观看进度都会丢失，无法恢复。"
                @confirm="clearAll"
            >
                <TButton size="small" variant="outline" theme="danger" :loading="clearing">
                    <template #icon><DeleteIcon /></template>
                    清除全部
                </TButton>
            </TPopconfirm>
        </header>

        <section v-if="list.length" class="history-panel">
            <div class="history-grid">
                <div v-for="item in list" :key="`${item.id}-${item.progress.partIndex}`" class="history-card">
                    <button type="button" class="history-open" @click="openDetail(item)">
                        <span class="history-shot">
                            <img :src="frameUrl(item)" :alt="item.title || item.code" loading="lazy" @error="onShotError($event, item)" />
                            <span class="history-play"><PlayCircleFilledIcon /></span>
                            <span class="history-bar"><i :style="{ width: `${Math.round(item.progress.percent * 100)}%` }" /></span>
                        </span>
                        <span class="history-body">
                            <span v-if="item.code" class="history-code code-text">{{ item.code }}</span>
                            <span class="history-title">{{ item.title || item.fileName || '未命名影片' }}</span>
                            <span class="history-meta">
                                <template v-if="item.progress.partIndex">第 {{ item.progress.partIndex + 1 }} 集 · </template>
                                {{ clock(item.progress.position) }} / {{ clock(item.progress.duration) }}
                                <i>{{ Math.round(item.progress.percent * 100) }}%</i>
                            </span>
                        </span>
                    </button>
                    <button type="button" class="history-remove" title="移除观看记录" aria-label="移除观看记录" @click="removeItem(item)">
                        <DeleteIcon />
                    </button>
                </div>
            </div>
        </section>

        <div v-else class="history-empty">
            <HistoryIcon class="empty-icon" />
            <strong>还没有观看记录</strong>
            <p>去媒体库挑一部开始，进度会自动记在这里。</p>
            <TButton theme="primary" @click="navigateTo('/library')">去媒体库</TButton>
        </div>
    </div>
</template>

<script setup lang="ts">
import { DeleteIcon, HistoryIcon, PlayCircleFilledIcon } from 'tdesign-icons-vue-next'

interface HistoryItem extends MovieListItem {
    progress: { position: number; duration: number; partIndex: number; updatedAt: number; percent: number }
}

const { data, refresh } = await useFetch<{ list: HistoryItem[] }>('/api/history')
const list = computed(() => data.value?.list || [])
const clearing = ref(false)
const removingId = ref('')

/** 移除单部影片的观看记录 */
const removeItem = async (item: HistoryItem): Promise<void> => {
    if (removingId.value) return
    removingId.value = String(item.uid ?? item.id)
    const res = await httpPost('/api/history', { action: 'remove', itemId: removingId.value })
    removingId.value = ''
    if (res.error) {
        MessagePlugin.error(res.msg || '移除失败')
        return
    }
    await refresh()
}

/** 清空全部观看记录 */
const clearAll = async (): Promise<void> => {
    clearing.value = true
    const res = await httpPost('/api/history', { action: 'clear' })
    clearing.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '清除失败')
        return
    }
    await refresh()
}

const fanartUrl = (item: HistoryItem): string => fanartImageUrl(item, 720)

/** 优先取「上次看到的那一帧」，没有 ffmpeg 或抽帧失败时回退背景图 */
const frameUrl = (item: HistoryItem): string =>
    `/api/image/frame?key=${encodeURIComponent(String(item.uid ?? item.id))}&t=${Math.floor(item.progress.position || 0)}&part=${item.progress.partIndex || 0}`

/** 回退只做一次，避免背景图也失败时来回请求 */
const onShotError = (event: Event, item: HistoryItem): void => {
    const img = event.target as HTMLImageElement
    if (img.dataset.fallback) return
    img.dataset.fallback = '1'
    const fallback = fanartUrl(item)
    // 抽帧失败再退背景图；连背景图都没有就把 img 收掉，避免留一个破图图标
    if (fallback) img.src = fallback
    else img.style.visibility = 'hidden'
}

const clock = (seconds: number): string => {
    const total = Math.max(0, Math.round(seconds || 0))
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}` : `${m} 分钟`
}

/** 列表页统一进详情，续播按钮放在详情页里 */
const openDetail = (item: HistoryItem): void => {
    void navigateTo(`/movie/${item.uid ?? item.id}`)
}

useHead({ title: '播放历史' })
</script>

<style scoped>
.history-heading {
    min-width: 0;
}

.history-count {
    margin-left: 8px;
    color: var(--app-muted);
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 400;
    vertical-align: middle;
}

.history-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 16px;
}

.history-card {
    position: relative;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-lg);
    background: var(--app-surface-raised);
    transition: transform 200ms ease,
    border-color 200ms ease,
    box-shadow 200ms ease;
}

/* 卡片主区域：承载原来的点击续播，仍占满整张卡片 */
.history-open {
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    text-align: left;
}

/* 右上角移除按钮：压在缩略图上，hover/聚焦才明显 */
.history-remove {
    position: absolute;
    top: 8px;
    right: 8px;
    display: grid;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid rgb(255 255 255 / 32%);
    border-radius: 8px;
    background: rgb(8 12 14 / 62%);
    color: #fff;
    cursor: pointer;
    opacity: 0.92;
    place-items: center;
    transition: opacity 160ms ease, background 160ms ease;
}

.history-card:hover .history-remove,
.history-remove:focus-visible {
    opacity: 1;
}

.history-remove:hover {
    background: var(--app-danger, #c0392b);
}

.history-remove:focus-visible {
    outline: 2px solid var(--app-gold);
    outline-offset: 2px;
}

.history-remove svg {
    font-size: 15px;
}

.history-card:hover {
    transform: translateY(-2px);
    border-color: var(--app-gold-line);
    box-shadow: var(--app-shadow-md);
}

.history-shot {
    position: relative;
    display: block;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: var(--app-surface-soft);
}

.history-shot img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.history-play {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgb(10 15 18 / 18%);
    color: #fff;
    font-size: 34px;
    opacity: 0;
    transition: opacity 180ms ease;
}

.history-card:hover .history-play {
    opacity: 1;
}

.history-bar {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 3px;
    background: rgb(255 255 255 / 24%);
}

.history-bar i {
    display: block;
    height: 100%;
    background: var(--app-gold);
}

.history-body {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 10px 12px 12px;
}

.history-code {
    color: var(--app-gold);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
}

.history-title {
    overflow: hidden;
    color: var(--app-ink);
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.history-meta {
    color: var(--app-muted);
    font-size: 11px;
}

.history-meta i {
    color: var(--app-gold);
    font-family: var(--font-mono);
    font-style: normal;
}

.history-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 64px 20px;
    color: var(--app-muted);
    text-align: center;
}

.history-empty strong {
    color: var(--app-ink);
    font-size: 15px;
}

.history-empty p {
    margin: 0 0 12px;
    font-size: 12px;
}

.empty-icon {
    width: 32px;
    height: 32px;
    color: var(--app-line-strong);
}

@media (max-width: 768px) {
    /* 标题与「清除全部」保持同一行，覆盖全局的 column 布局 */
    .page-header {
        align-items: center;
        flex-direction: row;
        justify-content: space-between;
        gap: 12px;
    }

    .history-heading {
        flex: 1 1 auto;
        min-width: 0;
    }

    .history-grid {
        grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
        gap: 12px;
    }

    /* 触屏没有 hover，移除按钮常驻显示 */
    .history-remove {
        opacity: 1;
    }
}
</style>
