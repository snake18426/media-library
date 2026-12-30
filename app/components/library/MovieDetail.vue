<!-- 影片详情弹窗：背景图（含播放位）+ 影片信息 / 编辑表单，桌面与移动用同一套 DOM，靠 grid-area 调顺序。 -->
<template>
    <!-- 弹窗走 teleport，SSR 不渲染目标节点，用 ClientOnly 包住避免水合节点数不一致 -->
    <ClientOnly>
        <TDialog
            v-model:visible="showMovieDetailPanel"
            :header="false"
            :close-btn="false"
            width="1120"
            :footer="false"
            placement="center"
            destroy-on-close
            dialog-class-name="movie-detail-dialog"
            :dialog-style="{ padding: '0', maxWidth: '96vw', maxHeight: '92vh', overflow: 'hidden', borderRadius: '16px' }"
        >
            <div class="detail-shell" :class="`is-${mode}`">
                <div class="detail-grid">
                    <!-- 标题区：海报 + 标签 + 标题（桌面在顶部，移动端在背景图下方） -->
                    <header class="hero">
                        <div class="hero-inner">
                            <div class="hero-poster">
                                <img v-if="posterOk" :src="posterSrc" :alt="MovieDetail.title" @error="posterFailed = true" />
                                <span v-else class="poster-empty">未生成封面</span>
                            </div>

                            <div class="hero-text">
                                <div class="hero-tags">
                                    <span v-if="MovieDetail.aiUncensored" class="tag-pill">AI 去码</span>
                                    <span v-if="MovieDetail.chineseSubtitle" class="tag-pill">中文字幕</span>
                                    <span v-if="MovieDetail.multiPart" class="tag-pill">分集</span>
                                    <span class="tag-pill">{{ mode === 'edit' ? '编辑中' : '信息展示' }}</span>
                                </div>
                                <h2 class="hero-title">{{ MovieDetail.title || '未命名影片' }}</h2>
                                <p class="hero-meta">
                                    <span class="code-text">{{ MovieDetail.code || 'NO CODE' }}</span>
                                    <span v-if="MovieDetail.releaseDate">{{ MovieDetail.releaseDate }}</span>
                                    <span v-if="MovieDetail.runtime">{{ MovieDetail.runtime }}</span>
                                    <span v-if="MovieDetail.maker">{{ MovieDetail.maker }}</span>
                                </p>
                            </div>

                            <div class="hero-actions">
                                <TButton variant="outline" :loading="loading" @click="scrapeMovieInfo">
                                    <template #icon><RefreshIcon /></template>
                                    重新刮削
                                </TButton>
                                <TButton variant="outline" :loading="loading" @click="cropVisible = true">
                                    <template #icon><Transform2Icon /></template>
                                    裁剪封面
                                </TButton>
                            </div>
                        </div>
                    </header>

                    <!-- 媒体区：完整背景图，中央是播放位，右下角可看大图 -->
                    <aside class="media">
                        <div class="shot">
                            <img v-if="fanartOk" :src="fanartSrc" :alt="MovieDetail.title" @error="fanartFailed = true" />
                            <span v-else class="shot-empty">暂无背景图</span>

                            <!-- 播放入口：打开全局播放器 -->
                            <button type="button" class="play-btn" title="播放" @click="handlePlay">
                                <PlayCircleFilledIcon />
                            </button>

                            <t-image-viewer close-on-overlay :images="viewerImages">
                                <template #trigger="{ open }">
                                    <button type="button" class="zoom-btn" title="查看大图" @click="open">
                                        <ZoomInIcon />
                                    </button>
                                </template>
                            </t-image-viewer>
                        </div>

                        <dl class="facts">
                            <dt>番号</dt>
                            <dd class="code-text">{{ MovieDetail.code || '—' }}</dd>
                            <dt>发行</dt>
                            <dd>{{ MovieDetail.releaseDate || '—' }}</dd>
                            <dt>时长</dt>
                            <dd>{{ MovieDetail.runtime || '—' }}</dd>
                            <dt>片商</dt>
                            <dd>{{ MovieDetail.maker || MovieDetail.studio || '—' }}</dd>
                            <dt>系列</dt>
                            <dd class="is-clamp">{{ MovieDetail.series || '—' }}</dd>
                        </dl>
                    </aside>

                    <!-- 信息区：展示模式只读，编辑模式表单 -->
                    <section class="info" :class="`is-${mode}`">
                        <template v-if="mode === 'view'">
                            <section class="block is-pills">
                                <h3>分类信息</h3>
                                <div v-if="MovieDetail.actors?.length" class="pill-row">
                                    <span class="label-chip">演员</span>
                                    <span v-for="actor in MovieDetail.actors" :key="actor" class="info-pill is-actor">{{ actor }}</span>
                                </div>
                                <div v-if="MovieDetail.genres?.length" class="pill-row">
                                    <span class="label-chip">类别</span>
                                    <span v-for="genre in MovieDetail.genres" :key="genre" class="info-pill">{{ genre }}</span>
                                </div>
                                <p v-if="!MovieDetail.actors?.length && !MovieDetail.genres?.length" class="empty-line">暂无演员与类别信息</p>
                            </section>

                            <section class="block is-prod">
                                <h3>制作信息</h3>
                                <dl class="fact-grid">
                                    <dt>导演</dt>
                                    <dd>{{ MovieDetail.director || '—' }}</dd>
                                    <dt>系列</dt>
                                    <dd>{{ MovieDetail.series || '—' }}</dd>
                                    <dt>制作商</dt>
                                    <dd>{{ MovieDetail.maker || '—' }}</dd>
                                    <dt>发行商</dt>
                                    <dd>{{ MovieDetail.studio || '—' }}</dd>
                                </dl>
                            </section>

                            <section class="block is-plot">
                                <h3>简介</h3>
                                <p class="plot">{{ MovieDetail.plot || '暂无简介' }}</p>
                            </section>
                        </template>

                        <template v-else>
                            <section class="field-section">
                                <h3>基本信息</h3>
                                <div class="field-grid is-three">
                                    <label class="field span-3">
                                        <span class="field-label">标题</span>
                                        <TTextarea v-model="MovieDetail.title" placeholder="影片标题" :autosize="{ minRows: 2, maxRows: 3 }" />
                                    </label>
                                    <label class="field">
                                        <span class="field-label">番号</span>
                                        <TInput v-model="MovieDetail.code" placeholder="ABC-123" />
                                    </label>
                                    <label class="field">
                                        <span class="field-label">发行日期</span>
                                        <TInput v-model="MovieDetail.releaseDate" placeholder="2024-01-01" />
                                    </label>
                                    <label class="field">
                                        <span class="field-label">时长</span>
                                        <TInput v-model="MovieDetail.runtime" placeholder="120 分钟" />
                                    </label>
                                </div>
                            </section>

                            <section class="field-section">
                                <h3>分类信息</h3>
                                <div class="field-grid">
                                    <label class="field span-2">
                                        <span class="field-label">演员</span>
                                        <t-tag-input
                                            v-model="MovieDetail.actors"
                                            placeholder="输入演员后回车"
                                            :tag-props="{ theme: 'primary', variant: 'light-outline', shape: 'round' }"
                                            excess-tags-display-type="break-line"
                                        />
                                    </label>
                                    <label class="field span-2">
                                        <span class="field-label">类别</span>
                                        <t-tag-input
                                            v-model="MovieDetail.genres"
                                            placeholder="输入类别后回车"
                                            :tag-props="{ theme: 'success', variant: 'light-outline', shape: 'round' }"
                                            excess-tags-display-type="break-line"
                                        />
                                    </label>
                                </div>
                            </section>

                            <section class="field-section">
                                <h3>制作信息</h3>
                                <div class="field-grid">
                                    <label class="field">
                                        <span class="field-label">导演</span>
                                        <TInput v-model="MovieDetail.director" placeholder="导演" />
                                    </label>
                                    <label class="field">
                                        <span class="field-label">系列</span>
                                        <TInput v-model="MovieDetail.series" placeholder="系列" />
                                    </label>
                                    <label class="field">
                                        <span class="field-label">制作商</span>
                                        <TInput v-model="MovieDetail.maker" placeholder="制作商" />
                                    </label>
                                    <label class="field">
                                        <span class="field-label">发行商</span>
                                        <TInput v-model="MovieDetail.studio" placeholder="发行商" />
                                    </label>
                                </div>
                            </section>

                            <section class="field-section">
                                <h3>简介</h3>
                                <label class="field">
                                    <TTextarea v-model="MovieDetail.plot" :autosize="{ minRows: 4, maxRows: 10 }" placeholder="剧情简介" />
                                </label>
                            </section>
                        </template>
                    </section>
                </div>

                <footer class="detail-foot">
                    <span class="foot-path" :title="MovieDetail.folder">{{ MovieDetail.folder || '未归档到媒体库' }}</span>
                    <template v-if="mode === 'view'">
                        <TButton variant="outline" @click="showMovieDetailPanel = false">关闭</TButton>
                        <TButton theme="primary" @click="startEdit">
                            <template #icon><EditIcon /></template>
                            编辑
                        </TButton>
                    </template>
                    <template v-else>
                        <TButton variant="outline" @click="cancelEdit">取消</TButton>
                        <TButton theme="primary" :loading="loading" @click="editMovieInfo">
                            <template #icon><CheckIcon /></template>
                            保存
                        </TButton>
                    </template>
                </footer>
            </div>
        </TDialog>
    </ClientOnly>

    <!-- 裁剪封面：与视频整理页共用同一个弹窗，支持右半边 / AI 人脸 / 手动三种方式 -->
    <CropDialog v-model:visible="cropVisible" :movie="MovieDetail" @cropped="onCropped" />
</template>

<script setup lang="ts">
import CropDialog from '../video/CropDialog.vue'
import { CheckIcon, EditIcon, PlayCircleFilledIcon, RefreshIcon, Transform2Icon, ZoomInIcon } from 'tdesign-icons-vue-next'

const loading = useLoading()
const showMovieDetailPanel = useMovieDetailVisible()
const MovieDetail = useMovieDetail()

/** 弹窗默认展示只读信息，点「编辑」才切到表单 */
const mode = ref<'view' | 'edit'>('view')
/** 进入编辑前保存一份快照，取消时还原（详情对象是列表项的浅拷贝） */
let snapshot: MovieListItem | null = null

/** 图片加载失败标记：文件缺失时显示占位文案，而不是浏览器的破图图标 */
const posterFailed = ref(false)
const fanartFailed = ref(false)
/** 图片地址：裁剪 / 抓取成功后追加时间戳，绕过浏览器缓存 */
const posterSrc = ref('')
const fanartSrc = ref('')

const withStamp = (url: string): string => (url.startsWith('data:') ? url : `${url}${url.includes('?') ? '&' : '?'}v=${Date.now()}`)

const refreshImageSources = (): void => {
    const poster = MovieDetail.value.posterSrc || MovieDetail.value.posterData
    const fanart = MovieDetail.value.fanartSrc || MovieDetail.value.fanartData
    posterSrc.value = poster ? withStamp(poster) : ''
    fanartSrc.value = fanart ? withStamp(fanart) : ''
}

const posterOk = computed(() => Boolean(posterSrc.value) && !posterFailed.value)
const fanartOk = computed(() => Boolean(fanartSrc.value) && !fanartFailed.value)
/** 大图查看器的图集：先背景后海报，缺图的自动跳过 */
const viewerImages = computed(() => [fanartSrc.value, posterSrc.value].filter(Boolean))

// 切换到另一部影片时回到展示模式，并重置图片状态
watch(
    () => MovieDetail.value.id,
    () => {
        mode.value = 'view'
        snapshot = null
        posterFailed.value = false
        fanartFailed.value = false
        refreshImageSources()
    },
    { immediate: true }
)

/** 播放：交给全局播放器（支持倍速、进度、续播与分集切换） */
const handlePlay = (): void => {
    if (!MovieDetail.value.id) return
    openPlayer({ ...MovieDetail.value })
}

const startEdit = (): void => {
    snapshot = JSON.parse(JSON.stringify(MovieDetail.value)) as MovieListItem
    mode.value = 'edit'
}

const cancelEdit = (): void => {
    if (snapshot) {
        Object.assign(MovieDetail.value, snapshot)
        snapshot = null
    }
    mode.value = 'view'
}

/** 裁剪封面弹窗：三种方式在弹窗里选择 */
const cropVisible = ref(false)

/** 裁剪完成：换新地址显示新封面，并让媒体库列表重新拉一次 */
const onCropped = (id: string): void => {
    if (id !== MovieDetail.value.id) return
    posterFailed.value = false
    MovieDetail.value.hasPoster = true
    MovieDetail.value.posterSrc = `/api/image/video?name=poster&key=${encodeURIComponent(MovieDetail.value.id)}`
    refreshImageSources()
    useListRevision().value += 1
}

/** 重新抓取资料：成功后回填标题、演员、类别等字段 */
const scrapeMovieInfo = async () => {
    loading.value = true
    const res = await httpGet<{ info: MovieListItem }>(`/api/movie/find?key=${encodeURIComponent(MovieDetail.value.id)}`)
    loading.value = false
    if (res.error || !res.info) {
        return MessagePlugin.error(res.msg || '抓取失败')
    }
    await MessagePlugin.success('抓取成功')
    MovieDetail.value.title = res.info.title
    MovieDetail.value.plot = res.info.plot
    MovieDetail.value.releaseDate = res.info.releaseDate
    MovieDetail.value.runtime = res.info.runtime
    MovieDetail.value.actors = res.info.actors
    MovieDetail.value.genres = res.info.genres
    MovieDetail.value.director = res.info.director
    MovieDetail.value.series = res.info.series
    MovieDetail.value.maker = res.info.maker
    MovieDetail.value.studio = res.info.studio
    MovieDetail.value.fanartSrc = ''
    MovieDetail.value.fanartData = 'data:image/jpeg;base64,' + (res.info.fanartData ?? '')
    fanartFailed.value = false
    refreshImageSources()
}

/** 保存详情：写回内存列表与 NFO，成功后回到展示模式 */
const editMovieInfo = async () => {
    if (!MovieDetail.value.id) return
    if (!MovieDetail.value.title) {
        return MessagePlugin.error('请填写标题')
    }
    if (!MovieDetail.value.releaseDate) {
        return MessagePlugin.error('请填写发行日期')
    }
    if (!MovieDetail.value.genres?.length) {
        return MessagePlugin.error('请填写类别')
    }
    const res = await httpPost('/api/movie/edit', {
        info: MovieDetail.value
    })
    if (res.error) {
        return MessagePlugin.error(res.msg)
    }
    snapshot = null
    mode.value = 'view'
    await MessagePlugin.success(res.msg)
}
</script>

<style scoped>
.detail-shell {
    display: flex;
    flex-direction: column;
    height: min(868px, calc(100vh - 40px));
    min-height: 0;
    background: var(--app-surface-raised);
}

/* 展示模式内容通常不多，让弹窗贴合内容高度，避免底部大片空白；编辑模式再撑高 */
.detail-shell.is-view {
    height: auto;
    max-height: min(868px, calc(100vh - 40px));
}

/*
 * 桌面：标题区横跨顶部，下面是「媒体栏 + 信息栏」两列。
 * 移动端（≤900px）用 grid-area 重排成「背景图 → 标题 → 信息」，与桌面共用同一套 DOM。
 */
.detail-grid {
    display: grid;
    flex: 1;
    grid-template-areas:
        'hero hero'
        'media info';
    grid-template-columns: 440px minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    min-height: 0;
    overflow: hidden;
}

.hero {
    grid-area: hero;
}

.media {
    grid-area: media;
}

.info {
    grid-area: info;
}

/* ---------- 标题区（深色条） ---------- */
.hero {
    padding: 18px 24px 16px;
    background: radial-gradient(120% 140% at 0% 0%, rgb(183 121 31 / 18%), transparent 60%), linear-gradient(180deg, #131a1d, #0d1315);
}

.hero-inner {
    display: flex;
    align-items: flex-end;
    gap: 18px;
}

.hero-poster {
    position: relative;
    flex: 0 0 104px;
    aspect-ratio: 0.703;
    overflow: hidden;
    border: 1px solid rgb(255 255 255 / 14%);
    border-radius: 10px;
    background: #1a2326;
    box-shadow: 0 18px 36px -18px rgb(0 0 0 / 85%);
}

.hero-poster img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
}

.poster-empty {
    display: grid;
    height: 100%;
    color: rgb(255 255 255 / 34%);
    font-size: 11px;
    place-items: center;
}

.hero-text {
    flex: 1;
    min-width: 0;
}

.hero-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.tag-pill {
    padding: 2px 8px;
    border: 1px solid rgb(255 255 255 / 22%);
    border-radius: 999px;
    color: rgb(255 255 255 / 72%);
    font-size: 11px;
    line-height: 1.6;
}

.tag-pill.is-strong {
    border-color: var(--app-gold);
    background: var(--app-gold);
    color: #241505;
    font-weight: 600;
}

.hero-title {
    display: -webkit-box;
    margin: 8px 0 0;
    overflow: hidden;
    color: #fff;
    font-family: var(--font-display);
    font-size: 19px;
    font-weight: 600;
    letter-spacing: -0.01em;
    line-height: 1.32;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
}

.hero-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: 8px 0 0;
    color: rgb(255 255 255 / 55%);
    font-size: 11px;
}

.hero-meta .code-text {
    color: var(--app-gold);
    font-weight: 700;
}

.hero-actions {
    display: flex;
    flex: 0 0 auto;
    gap: 8px;
}

.hero-actions :deep(.t-button) {
    border-color: rgb(255 255 255 / 24%);
    background: rgb(255 255 255 / 8%);
    color: #fff;
}

.hero-actions :deep(.t-button:hover) {
    border-color: rgb(255 255 255 / 40%);
    background: rgb(255 255 255 / 18%);
}

/* ---------- 媒体区 ---------- */
.media {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    padding: 18px 0 18px 24px;
    overflow-y: auto;
}

/* 背景图完整显示：宽度铺满，高度按原图比例，不裁切 */
.shot {
    position: relative;
    flex: 0 0 auto;
    width: 100%;
    min-height: 120px;
    overflow: hidden;
    border-radius: var(--app-radius-md);
    background: #0d1315;
}

.shot img {
    display: block;
    width: 100%;
    height: auto;
    max-height: 300px;
    object-fit: contain;
}

.shot-empty {
    display: grid;
    height: 200px;
    color: var(--app-faint);
    font-size: 11px;
    place-items: center;
}

/* 中央播放位：白描边圆钮，后续接入播放器只换点击行为 */
.play-btn {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    width: 56px;
    height: 56px;
    padding: 0;
    border: 1px solid rgb(255 255 255 / 55%);
    border-radius: 50%;
    background: rgb(8 12 14 / 45%);
    color: #fff;
    font-size: 34px;
    cursor: pointer;
    place-items: center;
    transform: translate(-50%, -50%);
    transition:
        background 160ms ease,
        transform 160ms ease,
        border-color 160ms ease;
    backdrop-filter: blur(4px);
}

.play-btn:hover {
    border-color: var(--app-gold);
    background: rgb(183 121 31 / 78%);
    transform: translate(-50%, -50%) scale(1.06);
}

.zoom-btn {
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: grid;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: rgb(8 12 14 / 58%);
    color: rgb(255 255 255 / 85%);
    font-size: 15px;
    cursor: zoom-in;
    place-items: center;
    transition: background 160ms ease;
}

.zoom-btn:hover {
    background: rgb(8 12 14 / 82%);
}

.facts {
    display: grid;
    grid-template-columns: 38px minmax(0, 1fr);
    align-content: start;
    gap: 7px 10px;
    margin: 0;
    font-size: 12px;
}

.facts dt {
    color: var(--app-faint);
    font-size: 11px;
}

.facts dd {
    margin: 0;
    overflow: hidden;
    color: var(--app-ink);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.facts dd.code-text {
    color: var(--app-gold);
    font-weight: 600;
}

.facts dd.is-clamp {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    white-space: normal;
}

/* ---------- 信息区 ---------- */
.info {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
    min-height: 0;
    padding: 18px 24px 20px;
    overflow-y: auto;
}

/* 展示模式：分类 / 制作并排，简介通栏，横向铺满不留大片空白 */
.info.is-view {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px 28px;
    align-content: start;
}

.info.is-view .is-plot {
    grid-column: 1 / -1;
}

.block + .block,
.field-section + .field-section {
    padding-top: 16px;
    border-top: 1px dashed var(--app-line);
}

/* 并排的两个 block 自带分隔会错位，这里交给列间距处理 */
.info.is-view .block + .block {
    padding-top: 0;
    border-top: 0;
}

.info.is-view .is-plot {
    padding-top: 14px;
    border-top: 1px dashed var(--app-line);
}

.block h3,
.field-section h3 {
    margin: 0 0 10px;
    color: var(--app-faint);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.12em;
}

.pill-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 8px;
}

.pill-row:last-child {
    margin-bottom: 0;
}

.label-chip {
    color: var(--app-muted);
    font-size: 11px;
    font-weight: 600;
}

.info-pill {
    padding: 2px 9px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-ink-soft);
    font-size: 11px;
    line-height: 1.7;
}

.info-pill.is-actor {
    border-color: var(--app-gold-line);
    background: var(--app-gold-soft);
    color: var(--app-gold-ink);
}

.fact-grid {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr);
    gap: 8px 14px;
    margin: 0;
    font-size: 12px;
}

.fact-grid dt {
    color: var(--app-faint);
    font-size: 11px;
}

.fact-grid dd {
    margin: 0;
    color: var(--app-ink);
    word-break: break-word;
}

.plot {
    margin: 0;
    color: var(--app-ink-soft);
    font-size: 12px;
    line-height: 1.75;
    white-space: pre-wrap;
}

.empty-line {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
}

/* ---------- 编辑表单 ---------- */
.field-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 16px;
}

.field-grid.is-three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
}

.field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
}

.field.span-2 {
    grid-column: span 2;
}

.field.span-3 {
    grid-column: span 3;
}

.field-label {
    color: var(--app-ink-soft);
    font-size: 11px;
    font-weight: 600;
}

.field :deep(.t-input),
.field :deep(.t-textarea__inner),
.field :deep(.t-tag-input) {
    border-radius: 8px;
}

.field :deep(.t-tag-input__inner) {
    min-width: 0;
}

.field :deep(.t-tag) {
    max-width: 100%;
    height: auto;
    overflow: hidden;
}

.field :deep(.t-tag > span) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* ---------- 底部操作条 ---------- */
.detail-foot {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 0 0 auto;
    padding: 12px 22px;
    border-top: 1px solid var(--app-line);
    background: var(--app-surface-soft);
}

.foot-path {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--app-faint);
    font-family: var(--font-mono);
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* ---------- 窄屏：背景图置顶 → 标题 → 信息 ---------- */
@media (max-width: 900px) {
    .detail-shell {
        height: min(92vh, calc(100vh - 16px));
    }

    /* 移动端改成竖向流：背景图 → 标题 → 关键信息 → 详情 */
    .detail-grid {
        display: flex;
        flex-direction: column;
        overflow-y: auto;
    }

    /* 拆掉媒体列的盒子，让图片与信息表各自参与纵向排序 */
    .media {
        display: contents;
    }

    .shot {
        order: 1;
    }

    .hero {
        order: 2;
    }

    .facts {
        order: 3;
    }

    .info {
        order: 4;
    }

    .shot {
        border-radius: 0;
        background: #0b1013;
    }

    .shot img {
        aspect-ratio: 16 / 9;
        height: auto;
        max-height: none;
        object-fit: contain;
    }

    .play-btn {
        width: 58px;
        height: 58px;
        font-size: 36px;
    }

    .zoom-btn {
        right: 10px;
        bottom: 10px;
    }

    .facts {
        grid-template-columns: 34px minmax(0, 1fr) 34px minmax(0, 1fr);
        padding: 14px 16px;
    }

    .hero {
        padding: 14px 16px;
    }

    .hero-inner {
        flex-wrap: wrap;
        gap: 14px;
        align-items: flex-start;
    }

    .hero-poster {
        flex: 0 0 84px;
    }

    .hero-title {
        font-size: 16px;
    }

    .hero-actions {
        flex: 0 0 100%;
    }

    .hero-actions :deep(.t-button) {
        flex: 1;
    }

    .info {
        padding: 16px;
        overflow: visible;
    }

    .info.is-view {
        grid-template-columns: minmax(0, 1fr);
        gap: 16px;
    }

    .info.is-view .block + .block {
        padding-top: 16px;
        border-top: 1px dashed var(--app-line);
    }

    /* 窄屏没有右上角关闭按钮的位置，靠底部的「关闭」按钮 */
    .foot-path {
        display: none;
    }
}

@media (max-width: 560px) {
    .field-grid,
    .field-grid.is-three {
        grid-template-columns: 1fr;
    }

    .field.span-2,
    .field.span-3 {
        grid-column: span 1;
    }

    .hero-poster {
        flex: 0 0 72px;
    }

    .detail-foot {
        padding: 10px 14px;
    }

    /* 两个按钮等分，指头好点 */
    .detail-foot :deep(.t-button) {
        flex: 1;
    }
}
</style>

<style>
/*
 * 弹窗由 TDialog teleport 到 body，作用域样式够不到它的内部结构，
 * 这里用 dialog-class-name 限定作用范围：去掉 __body 默认的上下 16px 内边距。
 */
.movie-detail-dialog .t-dialog__body {
    padding: 0;
}
</style>
