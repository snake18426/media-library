<!-- 标签：把所有标签按影片数排开，点一个进「全部影片」并按该标签筛选。 -->
<template>
    <div class="page-shell tags-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">标签</h1>
                <p class="page-subtitle">
                    共 {{ total }} 个标签，{{ tagged }} 次标注。
                </p>
            </div>
            <div class="header-actions">
                <div class="view-switch" role="group" aria-label="排序方式">
                    <button type="button" :class="{ 'is-active': sortBy === 'count' }" title="按影片数量排序" @click="sortBy = 'count'">
                        按影片数
                    </button>
                    <button type="button" :class="{ 'is-active': sortBy === 'name' }" title="按名称排序" @click="sortBy = 'name'">
                        按名称
                    </button>
                </div>
                <TInput v-model="keyword" class="tag-search" placeholder="搜标签" clearable>
                    <template #suffixIcon>
                        <SearchIcon />
                    </template>
                </TInput>
            </div>
        </header>

        <section v-if="filtered.length" class="surface-panel tags-panel">
            <NuxtLink
                v-for="tag in filtered"
                :key="tag.id"
                :to="`/library/all?tagId=${tag.id}&tagName=${encodeURIComponent(tag.name)}`"
                class="tag-chip"
                :title="`查看标签「${tag.name}」下的 ${tag.count} 部影片`"
            >
                <span class="tag-name">{{ tag.name }}</span>
                <span class="tag-count">{{ tag.count }}</span>
            </NuxtLink>
        </section>

        <div v-else class="empty-state">
            <BookmarkIcon class="empty-icon" />
            <strong>{{ keyword ? '没有匹配的标签' : '还没有标签' }}</strong>
            <p>{{ keyword ? '换个关键词试试。' : '刮削几部影片后，片商给的类别会出现在这里。' }}</p>
        </div>
    </div>
</template>

<script setup lang="ts">
import { BookmarkIcon, SearchIcon } from 'tdesign-icons-vue-next'

interface TagRow {
    id: number
    name: string
    count: number
}

const { data } = await useFetch<{ list: TagRow[]; total: number; tagged: number }>('/api/tags', {
    default: () => ({ list: [], total: 0, tagged: 0 })
})

const list = computed(() => data.value?.list || [])
const total = computed(() => data.value?.total || 0)
const tagged = computed(() => data.value?.tagged || 0)

const keyword = ref('')
const sortBy = ref<'count' | 'name'>('count')

const filtered = computed(() => {
    const needle = keyword.value.trim().toLowerCase()
    const matched = needle ? list.value.filter((tag) => tag.name.toLowerCase().includes(needle)) : [...list.value]
    if (sortBy.value === 'name') {
        matched.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
    } else {
        matched.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-Hans-CN'))
    }
    return matched
})

useHead({ title: '标签' })
</script>

<style scoped>
.tags-shell {
    gap: 16px;
}

.header-actions {
    display: inline-flex;
    align-items: center;
    gap: 10px;
}

.tag-search {
    width: 220px;
}

/* 排序切换：与演员页 / 媒体库分段控件同款 */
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

.view-switch button.is-active {
    background: var(--app-surface-raised);
    color: var(--app-ink);
    box-shadow: 0 1px 2px rgb(20 26 29 / 10%);
}

.tags-panel {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 18px;
}

.tag-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    padding: 5px 10px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-ink);
    font-size: 13px;
    text-decoration: none;
    transition:
        border-color 140ms ease,
        background 140ms ease,
        color 140ms ease;
}

.tag-chip:hover {
    border-color: var(--app-gold-line);
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
}

.tag-name {
    white-space: nowrap;
}

.tag-count {
    flex: none;
    padding: 0 6px;
    border-radius: 999px;
    background: rgb(20 26 29 / 6%);
    color: var(--app-faint);
    font-size: 11px;
}

:root[data-theme='dark'] .tag-count {
    background: rgb(255 255 255 / 8%);
}

@media (max-width: 768px) {
    .header-actions {
        flex: 1 1 100%;
        width: 100%;
    }

    .tag-search {
        flex: 1 1 auto;
        width: auto;
        min-width: 0;
    }

    .tags-panel {
        padding: 12px;
    }

    .tag-chip {
        padding: 6px 10px;
        font-size: 12px;
    }
}
</style>
