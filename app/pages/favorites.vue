<!-- 收藏页：所有点过心的影片 + 自定义片单。 -->
<template>
    <div class="page-shell fav-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">收藏与片单</h1>
                <p class="page-subtitle">点过心的影片都在这里；片单是自定义分组，同一部片可以放进多个片单。</p>
            </div>
            <div class="header-actions">
                <TButton size="small" variant="outline" theme="primary" @click="createNew">
                    <template v-slot:icon>
                        <t-icon name="plus" />
                    </template>
                    新建片单
                </TButton>
            </div>
        </header>

        <section class="fav-panel">
            <div class="fav-tabs">
                <button type="button" class="fav-tab" :class="{ 'is-active': !activeId }" @click="select(null)">
                    全部收藏
                    <em>{{ favoriteCount }}</em>
                </button>
                <button
                    v-for="item in collections"
                    :key="item.id"
                    type="button"
                    class="fav-tab"
                    :class="{ 'is-active': activeId === item.id }"
                    @click="select(item.id)"
                >
                    {{ item.name }}
                    <em>{{ item.count }}</em>
                    <span class="tab-edit" title="重命名片单" @click.stop="renameCollection(item)">改名</span>
                    <span class="tab-remove" title="删除片单" @click.stop="removeCollection(item)">×</span>
                </button>
            </div>

            <div v-if="movies.length" class="fav-grid">
                <MovieCard v-for="item in movies" :key="item.id" :item="item" layout="fanart" @open="goMovie" />
            </div>
            <div v-else class="empty-state">
                <HeartIcon class="empty-icon" />
                <strong>{{ activeId ? '这个片单还是空的' : '还没有收藏' }}</strong>
                <p>{{ activeId ? '在影片详情页把片子加入这个片单。' : '在影片卡片右下角点心形，或者在详情页点「收藏」。' }}</p>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import { HeartIcon } from 'tdesign-icons-vue-next'
import MovieCard from '../components/library/MovieCard.vue'

interface CollectionSummary {
    id: number
    name: string
    count: number
}

const activeId = ref<number | null>(null)

const { data: meta, refresh: refreshMeta } = await useFetch<{ list: CollectionSummary[]; favoriteCount: number }>('/api/collections', {
    default: () => ({ list: [], favoriteCount: 0 })
})
const collections = computed(() => meta.value?.list || [])
const favoriteCount = computed(() => meta.value?.favoriteCount || 0)

const { data: movieData, refresh: refreshList } = await useFetch<{ list: MovieListItem[] }>('/api/favorites', {
    query: computed(() => (activeId.value ? { collectionId: activeId.value } : {})),
    default: () => ({ list: [] })
})

const movies = computed(() => (movieData.value?.list || []).map(withThumbs))

/** 卡片需要缩略图地址，按列表宽度取合适尺寸 */
function withThumbs(item: MovieListItem): MovieListItem {
    return {
        ...item,
        posterSrc: posterImageUrl(item, 420),
        fanartSrc: fanartImageUrl(item, 720)
    }
}

const select = (id: number | null): void => {
    activeId.value = id
    void refreshList()
}

const goMovie = (item: MovieListItem): void => {
    void navigateTo(movieLink(item))
}


const createNew = async (): Promise<void> => {
    const name = await promptDialog('新建片单', '给片单起个名字，例如「深夜清单」')
    if (!name) return
    const res = await httpPost('/api/collections', { action: 'create', name })
    if (res.error) {
        MessagePlugin.error(res.msg || '创建失败')
        return
    }
    await refreshMeta()
    MessagePlugin.success('片单已创建')
}

/** 重命名：弹窗里直接带出原名，回车即提交 */
const renameCollection = async (item: CollectionSummary): Promise<void> => {
    const name = await promptDialog('重命名片单', item.name, item.name)
    if (!name || name === item.name) return
    const res = await httpPost('/api/collections', { action: 'rename', id: item.id, name })
    if (res.error) {
        MessagePlugin.error(res.msg || '重命名失败，名字可能重复')
        return
    }
    await refreshMeta()
    MessagePlugin.success('片单已改名')
}

const removeCollection = async (item: CollectionSummary): Promise<void> => {
    const ok = await confirmDialog('删除片单', `删除「${item.name}」？片单里的影片不会被删除。`)
    if (!ok) return
    const res = await httpPost('/api/collections', { action: 'delete', id: item.id })
    if (res.error) {
        MessagePlugin.error(res.msg || '删除失败')
        return
    }
    if (activeId.value === item.id) activeId.value = null
    await refreshMeta()
    await refreshList()
}

useHead({ title: '收藏与片单' })
</script>

<style scoped>
.fav-shell {
    padding-bottom: 40px;
}

.header-actions {
    display: flex;
    gap: 8px;
}

.fav-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 16px;
}

.fav-tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 12px;
    cursor: pointer;
    transition: border-color 0.16s ease,
    color 0.16s ease,
    background 0.16s ease;
}

.fav-tab:hover {
    border-color: var(--app-gold-line);
    color: var(--app-ink);
}

.fav-tab.is-active {
    border-color: var(--app-gold);
    background: var(--app-gold-soft);
    color: var(--app-ink);
    font-weight: 600;
}

.fav-tab em {
    color: var(--app-faint);
    font-style: normal;
    font-variant-numeric: tabular-nums;
}

/* 改名 / 删除只在悬停时出现，平时让标签保持干净 */
.tab-edit,
.tab-remove {
    margin-left: 2px;
    color: var(--app-faint);
    line-height: 1;
    opacity: 0;
    transition: opacity 0.14s ease,
    color 0.14s ease;
}

.tab-edit {
    font-size: 11px;
}

.tab-remove {
    font-size: 14px;
}

.fav-tab:hover .tab-edit,
.fav-tab:hover .tab-remove,
.fav-tab.is-active .tab-edit,
.fav-tab.is-active .tab-remove,
.tab-edit:focus-visible,
.tab-remove:focus-visible {
    opacity: 1;
}

.tab-edit:hover {
    color: var(--app-gold);
}

.tab-remove:hover {
    color: #d9534f;
}

.fav-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 16px;
}

.empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 72px 20px;
    color: var(--app-muted);
    text-align: center;
}

.empty-icon {
    width: 34px;
    height: 34px;
    color: var(--app-faint);
}

.empty-state strong {
    color: var(--app-ink);
    font-size: 14px;
}

.empty-state p {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
}

@media (max-width: 768px) {
    .fav-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
    }
}
</style>
