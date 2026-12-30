<!-- 概览：媒体库的格式 / 分辨率 / 体积 / 库分布 / 标签 Top，控制台的默认页。 -->
<template>
    <div class="page-shell stats-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">概览</h1>
                <p class="page-subtitle">媒体库的整体情况：格式、分辨率、体积、库分布与标签 Top。未探测分辨率的会归到「未探测」，可以点右侧补探测。</p>
            </div>
            <div class="header-actions">
                <TButton size="small" variant="outline" :loading="loading" @click="load">刷新</TButton>
            </div>
        </header>

        <section class="metric-row">
            <div class="surface-panel metric">
                <span class="metric-label">影片总数</span>
                <strong class="metric-value">{{ stats?.total ?? 0 }}</strong>
                <span class="metric-note">去重后条目</span>
            </div>
            <div class="surface-panel metric">
                <span class="metric-label">总容量</span>
                <strong class="metric-value">{{ formatSize(stats?.totalSize || 0) }}</strong>
                <span class="metric-note">全部文件合计</span>
            </div>
            <div class="surface-panel metric">
                <span class="metric-label">平均大小</span>
                <strong class="metric-value">{{ formatSize(averageSize) }}</strong>
                <span class="metric-note">总容量 ÷ 条目数</span>
            </div>
            <div class="surface-panel metric">
                <span class="metric-label">收藏</span>
                <strong class="metric-value">{{ stats?.favoriteCount ?? 0 }}</strong>
                <span class="metric-note">点过心的影片</span>
            </div>
        </section>

        <div class="stat-grid">
            <section class="surface-panel stat-card">
                <h2 class="block-title">视频格式</h2>
                <ul class="bar-list">
                    <li v-for="row in stats?.byFormat || []" :key="row.label">
                        <span class="bar-name">{{ row.label }}</span>
                        <span class="bar-track"><i :style="{ width: percent(row.count, maxOf(stats?.byFormat)) }" /></span>
                        <span class="bar-count">{{ row.count }}</span>
                        <span class="bar-size">{{ formatSize(row.size) }}</span>
                    </li>
                </ul>
            </section>

            <section class="surface-panel stat-card">
                <!-- 探测是「补全分辨率」这个面板自己的事，按钮就放在这里 -->
                <div class="block-head">
                    <h2 class="block-title">分辨率</h2>
                    <TButton v-if="probeLeft > 0" size="small" variant="outline" :loading="probing" @click="startProbe">
                        {{ probing ? `探测中 ${probeDone}/${probeTotal}` : `探测（剩 ${probeLeft}）` }}
                    </TButton>
                </div>
                <ul class="bar-list">
                    <li v-for="row in stats?.byResolution || []" :key="row.label">
                        <span class="bar-name">{{ row.label }}</span>
                        <span class="bar-track"><i :style="{ width: percent(row.count, maxOf(stats?.byResolution)) }" /></span>
                        <span class="bar-count">{{ row.count }}</span>
                        <span class="bar-size">{{ formatSize(row.size) }}</span>
                    </li>
                </ul>
            </section>

            <section class="surface-panel stat-card">
                <h2 class="block-title">体积分布</h2>
                <ul class="bar-list">
                    <li v-for="row in stats?.bySize || []" :key="row.label">
                        <span class="bar-name">{{ row.label }}</span>
                        <span class="bar-track"><i :style="{ width: percent(row.count, maxOf(stats?.bySize)) }" /></span>
                        <span class="bar-count">{{ row.count }}</span>
                        <span class="bar-size">{{ formatSize(row.size) }}</span>
                    </li>
                </ul>
            </section>

            <section class="surface-panel stat-card">
                <h2 class="block-title">媒体库分布</h2>
                <ul class="bar-list">
                    <li v-for="row in stats?.byLibrary || []" :key="row.label">
                        <span class="bar-name">{{ row.label }}</span>
                        <span class="bar-track"><i :style="{ width: percent(row.count, maxOf(stats?.byLibrary)) }" /></span>
                        <span class="bar-count">{{ row.count }}</span>
                        <span class="bar-size">{{ formatSize(row.size) }}</span>
                    </li>
                </ul>
            </section>

            <section class="surface-panel stat-card">
                <h2 class="block-title">热门类别</h2>
                <div v-if="stats?.topGenres?.length" class="tag-cloud">
                    <TButton
                        v-for="tag in stats.topGenres"
                        :key="tag.name"
                        tag="a"
                        :href="genreHref(tag.name)"
                        variant="text"
                        size="small"
                        class="cloud-tag"
                        :title="`看类别「${tag.name}」的全部影片`"
                        @click.prevent="go(genreHref(tag.name))"
                    >
                        {{ tag.name }}<em>{{ tag.count }}</em>
                    </TButton>
                </div>
                <p v-else class="stat-empty">还没有类别数据，先刮削一次。</p>
            </section>

            <section class="surface-panel stat-card">
                <h2 class="block-title">高频演员</h2>
                <div v-if="stats?.topActors?.length" class="tag-cloud">
                    <TButton
                        v-for="tag in stats.topActors"
                        :key="tag.name"
                        tag="a"
                        :href="actorHref(tag.name)"
                        variant="text"
                        size="small"
                        class="cloud-tag is-actor"
                        :title="`查看演员「${tag.name}」`"
                        @click.prevent="go(actorHref(tag.name))"
                    >
                        {{ tag.name }}<em>{{ tag.count }}</em>
                    </TButton>
                </div>
                <p v-else class="stat-empty">还没有演员数据，先刮削一次。</p>
            </section>
        </div>
    </div>
</template>

<script setup lang="ts">
interface StatsBucket {
    label: string
    count: number
    size: number
}

interface StatsSnapshot {
    total: number
    totalSize: number
    favoriteCount: number
    probed: number
    byFormat: StatsBucket[]
    byResolution: StatsBucket[]
    bySize: StatsBucket[]
    byLibrary: StatsBucket[]
    topGenres: { name: string; count: number }[]
    topActors: { name: string; count: number }[]
}

const { data, pending: loading, refresh } = await useFetch<StatsSnapshot>('/api/stats', { default: () => null })
const stats = computed(() => data.value)

/** 演员名 → 档案 id：有档案就进演员页，没有就退回到按演员筛选 */
const { data: actorData } = await useFetch<{ list: { id: number; name: string }[] }>('/api/actors', {
    default: () => ({ list: [] })
})
const actorIdByName = computed(() => new Map((actorData.value?.list || []).map((actor) => [actor.name, actor.id])))

const actorLink = (name: string): { path: string; query?: Record<string, string> } => {
    const id = actorIdByName.value.get(name)
    return id ? { path: `/actor/${id}` } : { path: '/library/all', query: { searchType: 'actors', searchKey: name } }
}

/*
 * 标签用 TButton（tag="a"）而不是 NuxtLink：整套按钮的深色、悬停、焦点态都跟着主题走。
 * href 交给浏览器（中键/右键「新标签打开」照常可用），左键仍走路由跳转。
 */
const router = useRouter()
const genreHref = (name: string): string => router.resolve({ path: '/library/all', query: { searchType: 'genres', searchKey: name } }).fullPath
const actorHref = (name: string): string => router.resolve(actorLink(name)).fullPath
const go = (href: string): void => {
    void navigateTo(href)
}

const load = async (): Promise<void> => {
    await refresh()
}

const averageSize = computed(() => {
    const total = stats.value?.total || 0
    return total ? Math.round((stats.value?.totalSize || 0) / total) : 0
})

const maxOf = (rows?: StatsBucket[]): number => Math.max(1, ...(rows || []).map((row) => row.count))

const percent = (value: number, max: number): string => `${Math.max(4, Math.round((value / max) * 100))}%`

const formatSize = (bytes: number): string => {
    if (!bytes) return '0 GB'
    const gb = bytes / 1024 / 1024 / 1024
    if (gb >= 1024) return `${(gb / 1024).toFixed(2)} TB`
    if (gb >= 1) return `${gb.toFixed(0)} GB`
    return `${(bytes / 1024 / 1024).toFixed(0)} MB`
}

/*
 * 探测分辨率：后端一次只跑一小批（ffprobe 很贵），前端按 remaining 连续调用，
 * 期间按钮显示进度；估算不出来就别谎报，只显示已处理条数。
 */
const probing = ref(false)
const probeDone = ref(0)
const probeTotal = ref(0)
const probeLeft = computed(() => Math.max(0, (stats.value?.total || 0) - (stats.value?.probed || 0)))

const startProbe = async (): Promise<void> => {
    if (probing.value) return
    probing.value = true
    probeTotal.value = probeLeft.value
    probeDone.value = 0
    try {
        for (; ;) {
            const res = await httpPost<{ done: number; failed: number; remaining: number }>('/api/movie/probe', { limit: 60 })
            if (res.error) {
                MessagePlugin.error(res.msg || '探测失败')
                break
            }
            probeDone.value += Number(res.done) || 0
            // 一条都没成功：多半是 ffprobe 起不来（没有二进制 / 环境不允许创建子进程），别再空转
            if (!res.done && res.failed) {
                MessagePlugin.error('探测没有成功，检查 ffprobe 是否可用（设置 → 播放 会显示路径）')
                break
            }
            if (!res.remaining) break
        }
        await refresh()
        MessagePlugin.success(`已探测 ${probeDone.value} 部`)
    } finally {
        probing.value = false
    }
}

useHead({ title: '概览' })
</script>

<style scoped>
.stats-shell {
    padding-bottom: 40px;
}

.header-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}

.metric-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
}

.metric {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 16px 18px;
}

.metric-label {
    color: var(--app-faint);
    font-size: 11px;
}

.metric-value {
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 24px;
    font-weight: 600;
    letter-spacing: -0.02em;
}

.metric-note {
    color: var(--app-faint);
    font-size: 11px;
}

.stat-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(420px, 1fr));
    gap: 14px;
}

.stat-card {
    padding: 18px 20px;
}

.block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;
}

.block-head .block-title {
    margin: 0;
}

.block-title {
    margin: 0 0 12px;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 14px;
    font-weight: 600;
}

.bar-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.bar-list li {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr) 48px 74px;
    align-items: center;
    gap: 10px;
    font-size: 12px;
}

.bar-name {
    overflow: hidden;
    color: var(--app-ink-soft);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bar-track {
    overflow: hidden;
    height: 6px;
    border-radius: 999px;
    background: var(--app-surface-soft);
}

.bar-track i {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--app-gold), var(--app-gold-line));
}

.bar-count {
    color: var(--app-muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
}

.bar-size {
    color: var(--app-faint);
    text-align: right;
    font-variant-numeric: tabular-nums;
}

.tag-cloud {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

/* 标签是 TButton 的文字变体：这里覆盖掉按钮默认的内边距与高度，回到胶囊形 */
.cloud-tag.cloud-tag {
    height: auto;
    min-height: 0;
    padding: 4px 10px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 11px;
    text-decoration: none;
    transition: border-color 0.16s ease,
    color 0.16s ease;
}

.cloud-tag.cloud-tag:hover {
    border-color: var(--app-gold-line);
    background: var(--app-surface-soft);
    color: var(--app-ink);
}

.cloud-tag.is-actor.cloud-tag {
    border-color: var(--app-gold-line);
    background: var(--app-gold-soft);
    color: var(--app-gold-ink);
}

.cloud-tag.is-actor.cloud-tag:hover {
    border-color: var(--app-gold-line);
    background: var(--app-gold-soft);
    color: var(--app-gold-ink);
}

.cloud-tag em {
    color: var(--app-faint);
    font-style: normal;
    font-variant-numeric: tabular-nums;
}

.stat-empty {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
}

@media (max-width: 1080px) {
    .metric-row {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .stat-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 640px) {
    /* 指标卡只有「标签 + 数字 + 注释」，两列完全放得下，首屏能看到全部四张 */
    .metric-row {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
    }

    .metric {
        padding: 13px 14px;
    }

    .metric-value {
        font-size: 21px;
    }

    .bar-list li {
        grid-template-columns: 110px minmax(0, 1fr) 40px;
    }

    .bar-size {
        display: none;
    }
}
</style>
