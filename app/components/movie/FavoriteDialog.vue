<!-- 收藏弹窗：选片单后收藏。还没有任何片单时，保存会自动归入「默认收藏夹」。 -->
<template>
    <ClientOnly>
        <TDialog v-model:visible="visible" :header="item?.favorite ? '收藏设置' : '加入收藏'" width="460" :footer="false" @close="close">
            <div v-if="item" class="fav-dialog">
                <p class="fav-movie">{{ item.code || item.title || '未命名影片' }}</p>
                <p class="fav-tip">选一个或多个片单；不选且还没建过片单时，会存入「默认收藏夹」。</p>

                <!-- 整行都是按钮：受控的 TCheckbox 在弹窗里点空白处不触发 change，自己画勾更稳 -->
                <p v-if="loading" class="fav-tip">正在读取片单…</p>
                <div v-else-if="collections.length" class="fav-list">
                    <button
                        v-for="entry in collections"
                        :key="entry.id"
                        type="button"
                        class="fav-row"
                        :class="{ 'is-on': picked.includes(entry.id) }"
                        @click="toggle(entry.id, !picked.includes(entry.id))"
                    >
                        <span class="fav-check"><CheckIcon v-if="picked.includes(entry.id)" /></span>
                        <span class="fav-name">{{ entry.name }}</span>
                        <span class="fav-count">{{ entry.count }}</span>
                    </button>
                </div>
                <p v-else class="fav-empty">还没有片单，保存后自动放进「默认收藏夹」。</p>

                <div class="fav-new">
                    <TInput v-model="newName" placeholder="新建片单，例如「深夜清单」" @enter="createCollection" />
                    <TButton size="small" variant="outline" :loading="creating" @click="createCollection">新建</TButton>
                </div>

                <div class="fav-actions">
                    <TButton v-if="item.favorite" variant="outline" theme="danger" @click="removeFavorite">取消收藏</TButton>
                    <span class="fav-spacer" />
                    <TButton variant="outline" @click="close">取消</TButton>
                    <TButton theme="primary" :loading="saving" @click="save">保存</TButton>
                </div>
            </div>
        </TDialog>
    </ClientOnly>
</template>

<script setup lang="ts">
import { CheckIcon } from 'tdesign-icons-vue-next'
interface CollectionSummary {
    id: number
    name: string
    count: number
}

const { state, close } = useFavoriteDialog()
const favoriteTick = useFavoriteTick()
const visible = computed({
    get: () => state.value.visible,
    set: (value: boolean) => {
        if (!value) close()
    }
})
const item = computed(() => state.value.item)

const collections = ref<CollectionSummary[]>([])
const picked = ref<number[]>([])
const newName = ref('')
const saving = ref(false)
const creating = ref(false)
const loading = ref(false)

/** 每次打开都重新拉片单，顺便拿到这部片已在哪些片单里 */
watch(visible, async (open) => {
    if (!open || !item.value) return
    newName.value = ''
    loading.value = true
    // 加载期间不渲染列表：否则网络慢时用户先点了，回来的 memberOf 会把选择覆盖掉
    collections.value = []
    picked.value = []
    try {
        const res = await httpGet<{ list: CollectionSummary[]; memberOf: number[] }>('/api/collections', {
            itemId: item.value.uid || item.value.id
        })
        if (res.error) return
        collections.value = res.list || []
        picked.value = res.memberOf || []
    } finally {
        loading.value = false
    }
})

const toggle = (id: number, checked: boolean): void => {
    picked.value = checked ? [...new Set([...picked.value, id])] : picked.value.filter((value) => value !== id)
}

const createCollection = async (): Promise<void> => {
    const name = newName.value.trim()
    if (!name) return
    creating.value = true
    try {
        const res = await httpPost<{ collection: CollectionSummary }>('/api/collections', { action: 'create', name })
        if (res.error) {
            MessagePlugin.error(res.msg || '创建失败')
            return
        }
        const created = res.collection
        if (created) {
            collections.value = [...collections.value, created]
            picked.value = [...new Set([...picked.value, created.id])]
        }
        newName.value = ''
    } finally {
        creating.value = false
    }
}

const save = async (): Promise<void> => {
    const movie = item.value
    if (!movie) return
    saving.value = true
    try {
        const res = await httpPost<{ favorite: boolean }>('/api/movie/favorite', {
            key: movie.uid || movie.id,
            favorite: true,
            collectionIds: picked.value
        })
        if (res.error) {
            MessagePlugin.error(res.msg || '收藏失败')
            return
        }
        movie.favorite = true
        favoriteTick.value += 1
        MessagePlugin.success(picked.value.length ? '已加入收藏与片单' : '已收藏')
        close()
    } finally {
        saving.value = false
    }
}

const removeFavorite = async (): Promise<void> => {
    const movie = item.value
    if (!movie) return
    saving.value = true
    try {
        const res = await httpPost('/api/movie/favorite', { key: movie.uid || movie.id, favorite: false })
        if (res.error) {
            MessagePlugin.error(res.msg || '操作失败')
            return
        }
        movie.favorite = false
        favoriteTick.value += 1
        MessagePlugin.success('已取消收藏')
        close()
    } finally {
        saving.value = false
    }
}
</script>

<style scoped>
.fav-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.fav-movie {
    margin: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 15px;
    font-weight: 600;
}

.fav-tip,
.fav-empty {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
}

.fav-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 240px;
    overflow-y: auto;
}

.fav-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 7px 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
}

.fav-row:hover {
    background: var(--app-surface-soft);
}

/* 自绘勾选框：18px 圆角方块，选中时填金色 */
.fav-check {
    display: grid;
    width: 18px;
    height: 18px;
    flex: none;
    border: 1px solid var(--app-line-strong);
    border-radius: 5px;
    color: #241505;
    font-size: 12px;
    place-items: center;
    transition:
        background 0.16s ease,
        border-color 0.16s ease;
}

.fav-row.is-on .fav-check {
    border-color: var(--app-gold);
    background: var(--app-gold);
}

.fav-name {
    flex: 1;
    color: var(--app-ink);
    font-size: 13px;
}

.fav-count {
    color: var(--app-faint);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
}

.fav-new {
    display: flex;
    gap: 8px;
}

.fav-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-top: 6px;
    border-top: 1px solid var(--app-line);
}

.fav-spacer {
    flex: 1;
}
</style>
