<!-- 影片页：/movie/:id，详情从弹窗改成独立页面。 -->
<template>
    <div class="movie-page">
        <div v-if="movie" class="movie-shell">
            <!-- 顶部：图资分离。左列 fanart 完整 contain 展示（永不裁切、无遮罩），
                 右列实色资料面板（主题配色，不压任何图），手机端上下堆叠。 -->
            <section v-if="!editing" class="movie-hero">
                <div class="hero-media">
                    <!-- 背景图只认背景图：缺了就显示文字占位，不拿竖版封面撑成横版 -->
                    <img v-if="fanartUrl" class="hero-shot" :src="fanartUrl" :alt="`${movie.title || movie.code || '影片'}背景图`" />
                    <span v-else class="hero-shot-empty">无背景图</span>
                    <button type="button" class="stage-play" title="播放影片" aria-label="播放影片" @click="play">
                        <PlayIcon />
                    </button>
                </div>

                <div class="hero-panel">
                    <div class="panel-head">
                        <div v-if="posterUrl && !posterBroken" class="panel-poster">
                            <img :src="posterUrl" :alt="movie.title || movie.code" @error="posterBroken = true" />
                        </div>
                        <div class="panel-title">
                            <h1 class="hero-title">{{ movie.title || movie.fileName || '未命名影片' }}</h1>
                            <p v-if="movie.code" class="hero-code code-text">{{ movie.code }}</p>
                            <!-- 时长 / 媒体库合成一行 meta -->
                            <div class="hero-meta">
                                <span v-if="runtimeText">{{ runtimeText }}</span>
                                <span v-if="movie.score" class="hero-score" title="影片评分">· ★ {{ movie.score }}</span>
                                <span v-if="movie.uncensored">· 无码</span>
                                <span v-if="movie.chineseSubtitle">· 中字</span>
                                <span v-if="movie.multiPart">· 分集</span>
                            </div>
                        </div>
                    </div>

                    <div class="hero-actions">
                        <TButton theme="primary" size="large" class="play-primary" @click="play">
                            <template #icon>
                                <PlayIcon />
                            </template>
                            播放
                        </TButton>
                        <TButton variant="outline" :class="{ 'is-fav': isFavorite }" @click="openFavoriteDialog(movie)">
                            <template #icon>
                                <HeartFilledIcon v-if="isFavorite" />
                                <HeartIcon v-else />
                            </template>
                            {{ isFavorite ? '已收藏' : '收藏' }}
                        </TButton>
                        <!-- 编辑放在收藏后面：看片顺手改资料，不用再去翻管理条 -->
                        <TButton variant="outline" @click="startEdit">编辑资料</TButton>
                    </div>

                    <div v-if="scrapeTask" class="hero-progress">
                        <span class="hero-progress-stage">{{ scrapeTask.stage || '排队中' }}</span>
                        <span class="hero-progress-track"><i :style="{ width: `${scrapeTask.progress}%` }" /></span>
                        <em>{{ scrapeTask.progress }}%</em>
                    </div>

                    <!-- 导演 / 系列 / 制作商 / 发行商：两列小网格，值可点去筛选 -->
                    <dl v-if="detailRows.length" class="hero-detail">
                        <div v-for="row in detailRows" :key="row.label" class="detail-cell">
                            <dt>{{ row.label }}</dt>
                            <dd>
                                <button
v-if="row.searchType" type="button" class="info-link" :title="`筛选${row.label}「${row.value}」`"
                                        @click="openTag(row.searchType, row.searchKey || row.value)"
                                >{{ row.value }}
                                </button>
                                <template v-else>{{ row.value }}</template>
                            </dd>
                        </div>
                        <div v-if="movie.releaseDate && year" class="detail-cell">
                            <dt>发行日期</dt>
                            <dd>
                                <button type="button" class="meta-link" :title="`筛选「${year}」的影片`" @click="openTag('releaseDate', year)">
                                    {{ movie.releaseDate }}
                                </button>
                            </dd>
                        </div>
                        <span v-else-if="movie.releaseDate">{{ movie.releaseDate }}</span>
                    </dl>

                    <!-- 低频维护操作压到面板底部，和「阅读区」分开 -->
                    <div class="manage-bar">
                        <span class="manage-label">影片管理</span>
                        <div class="manage-actions">
                            <TButton size="small" variant="outline" :loading="rescraping" @click="rescrape">重新刮削</TButton>
                            <!-- 裁封面是从背景图里取一块，没有背景图就无从下手，直接不给这个入口 -->
                            <TButton v-if="hasFanart" size="small" variant="outline" @click="cropVisible = true">生成海报</TButton>
                            <TButton size="small" variant="outline" @click="openFramePicker">生成背景图</TButton>
                            <TButton size="small" theme="danger" variant="outline" @click="openDeleteDialog">删除影片</TButton>
                        </div>
                    </div>
                </div>
            </section>

            <!-- 编辑资料改成页内表单：查看和修改都不再跳弹窗 -->
            <section v-if="editing" class="edit-panel surface-panel">
                <div class="edit-head">
                    <div class="edit-head-copy">
                        <h2 class="block-title">编辑资料</h2>
                        <p>保存后会写回 NFO 并同步列表；改了标题 / 演员 / 日期时，目录会按命名模板一起改名（设置里关掉「按模板重命名」则只改资料）。</p>
                    </div>
                    <!-- 表单很长，保存放在头部：不用滚到最底下才找得到 -->
                    <div class="edit-actions">
                        <TButton variant="outline" @click="cancelEdit">取消</TButton>
                        <TButton theme="primary" :loading="saving" @click="saveEdit">保存资料</TButton>
                    </div>
                </div>

                <div class="edit-grid">
                    <label class="edit-field">
                        <span>标题</span>
                        <TInput v-model="form.title" placeholder="影片标题" />
                    </label>
                    <label class="edit-field">
                        <span>发行日期</span>
                        <TInput v-model="form.releaseDate" placeholder="2024-01-01" />
                    </label>
                    <label class="edit-field">
                        <span>导演<em>回车添加</em></span>
                        <TTagInput v-model="form.director" placeholder="输入导演名后回车" />
                    </label>
                    <label class="edit-field">
                        <span>系列</span>
                        <TInput v-model="form.series" />
                    </label>
                    <label class="edit-field">
                        <span>制作商</span>
                        <TInput v-model="form.maker" />
                    </label>
                    <label class="edit-field">
                        <span>发行商</span>
                        <TInput v-model="form.studio" />
                    </label>
                    <label class="edit-field is-wide">
                        <span>演员<em>回车添加，支持粘贴多个</em></span>
                        <TTagInput v-model="form.actors" placeholder="输入演员名后回车" />
                    </label>
                    <label class="edit-field is-wide">
                        <span>类别<em>回车添加，支持粘贴多个</em></span>
                        <TTagInput v-model="form.genres" placeholder="输入类别后回车" />
                    </label>
                    <label class="edit-field is-wide">
                        <span>简介</span>
                        <TTextarea v-model="form.plot" :autosize="{ minRows: 4, maxRows: 10 }" placeholder="剧情简介" />
                    </label>
                    <div class="edit-field is-wide">
                        <span>图片<em>上传 / 删除即时生效，不用点「保存资料」</em></span>
                        <div class="edit-images">
                            <div class="edit-image">
                                <span class="edit-image-thumb" :class="{ 'is-empty': !posterThumb }">
                                    <img v-if="posterThumb" :src="posterThumb" alt="当前封面" @error="posterThumb = ''" />
                                    <em v-else>无封面</em>
                                </span>
                                <div class="edit-image-body">
                                    <span class="edit-image-title">封面<em>{{ movie.hasPoster ? '点「更换」上传新封面' : '还没有封面，可以从背景图裁一张' }}</em></span>
                                    <div class="edit-image-actions">
                                        <TUpload
                                            theme="custom"
                                            :auto-upload="false"
                                            accept="image/*"
                                            :disabled="imageBusy"
                                            @select-change="(files: File[]) => onPickFiles(files, 'poster')"
                                        >
                                            <TButton size="small" variant="outline" :loading="imageBusy">更换</TButton>
                                        </TUpload>
                                        <TButton size="small" variant="outline" theme="danger" :loading="imageBusy" :disabled="!movie.hasPoster" @click="removeImage('poster')">
                                            删除
                                        </TButton>
                                    </div>
                                </div>
                            </div>

                            <div class="edit-image">
                                <span class="edit-image-thumb is-wide" :class="{ 'is-empty': !fanartThumb }">
                                    <img v-if="fanartThumb" :src="fanartThumb" alt="当前背景图" @error="fanartThumb = ''" />
                                    <em v-else>无背景图</em>
                                </span>
                                <div class="edit-image-body">
                                    <span class="edit-image-title">背景图<em>{{ movie.hasFanart ? '点「更换」上传新背景图' : '也可以点「生成背景图」从片子里取一帧' }}</em></span>
                                    <div class="edit-image-actions">
                                        <TUpload
                                            theme="custom"
                                            :auto-upload="false"
                                            accept="image/*"
                                            :disabled="imageBusy"
                                            @select-change="(files: File[]) => onPickFiles(files, 'fanart')"
                                        >
                                            <TButton size="small" variant="outline" :loading="imageBusy">更换</TButton>
                                        </TUpload>
                                        <TButton size="small" variant="outline" theme="danger" :loading="imageBusy" :disabled="!movie.hasFanart" @click="removeImage('fanart')">
                                            删除
                                        </TButton>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="gallery-manage">
                    <div class="gallery-manage-head">
                        <div class="block-copy">
                            <h2 class="block-title">剧照管理</h2>
                            <p class="block-sub">上传 / 删除即时生效，不用点「保存资料」</p>
                        </div>
                    </div>
                    <div v-if="extras.gallery.length" class="gallery-manage-grid">
                        <div v-for="(src, index) in extras.gallery" :key="src" class="gallery-manage-item">
                            <img :src="src" :alt="`剧照 ${index + 1}`" loading="lazy" />
                            <button type="button" class="gallery-remove" :disabled="galleryBusy" title="删除这张剧照" @click="removeGallery(index)">×</button>
                        </div>
                        <TUpload
                            theme="image"
                            :auto-upload="false"
                            accept="image/*"
                            multiple
                            :disabled="galleryBusy"
                            @select-change="onGallerySelect"
                        />
                    </div>
                    <p v-else class="upload-hint">还没有剧照，点右上角「上传剧照」添加。</p>
                </div>

            </section>

            <div v-if="!editing" class="movie-cols">
                <section class="surface-panel movie-info">
                    <h2 class="block-title">简介</h2>
                    <p v-if="movie.plot" class="plot">{{ movie.plot }}</p>
                    <p v-else class="plot is-empty">这部影片还没有简介，重新刮削一次可能会补上。</p>

                    <div v-if="movie.genres?.length" class="genres">
                        <span
                            v-for="genre in movie.genres" :key="genre" class="genre-chip is-link" role="button" tabindex="0" :title="`筛选类别「${genre}」`"
                            @click="openGenre(genre)" @keydown.enter="openGenre(genre)"
                        >{{ genre }}</span>
                    </div>

                    <div v-if="extras.actors.length" class="info-actors">
                        <h3 class="info-subtitle">演员</h3>
                        <div class="info-actors-row">
                            <span
                                v-for="actor in extras.actors"
                                :key="actor.name"
                                class="actor-chip"
                            >
                                <span class="actor-face-wrap">
                                    <NuxtLink
                                        :to="actorHref(actor)"
                                        class="actor-face-chip"
                                        :title="actor.id ? `查看「${actor.canonical || actor.name}」资料` : `筛选演员「${actor.name}」`"
                                    >
                                        <span class="actor-face" :class="{ 'is-empty': !actor.avatar }">
                                            <img v-if="actor.avatar" :src="actor.avatar" :alt="actor.name" loading="lazy" />
                                            <template v-else>{{ actor.name.slice(0, 1) }}</template>
                                        </span>
                                    </NuxtLink>
                                    <button
                                        type="button"
                                        class="chip-fav"
                                        :class="{ 'is-fav': isActorFav(actor) }"
                                        :title="isActorFav(actor) ? '取消收藏' : '收藏这位演员'"
                                        @click="toggleActorFavorite(actor)"
                                    >
                                        <CheckIcon v-if="isActorFav(actor)" />
                                        <HeartIcon v-else />
                                    </button>
                                </span>
                                <span class="chip-name-row">{{ actor.name }}</span>
                            </span>
                        </div>
                    </div>
                    <div v-else-if="movie.actors?.length" class="info-actors">
                        <h3 class="info-subtitle">演员</h3>
                        <div class="info-actors-row">
                            <NuxtLink
                                v-for="actor in movie.actors"
                                :key="actor"
                                :to="plainActorHref(actor)"
                                class="actor-face-chip is-plain"
                                :title="`查看演员「${actor}」`"
                            >{{ actor }}</NuxtLink>
                        </div>
                    </div>

                </section>

                <aside class="surface-panel movie-side">
                    <div class="block-head is-tight">
                        <h2 class="block-title">文件</h2>
                        <span v-if="mediaFiles.length > 1" class="file-count">{{ mediaFiles.length }} 集</span>
                    </div>

                    <!-- 每个分集一行：容器 / 编码 / 分辨率来自扫描时的探测结果 -->
                    <ul v-if="mediaFiles.length" class="file-list">
                        <li v-for="file in mediaFiles" :key="file.index" class="file-item">
                            <div class="file-row">
                                <span class="file-label">{{ file.label }}</span>
                                <span class="file-name code-text" :title="file.fileName">{{ file.fileName }}</span>
                            </div>
                            <p class="file-meta">
                                {{ formatSize(file.size) }}
                                <template v-if="file.duration"> · {{ formatDuration(file.duration) }}</template>
                                <template v-if="file.width"> · {{ file.width }}×{{ file.height }}</template>
                            </p>
                            <div class="file-tags">
                                <span v-if="file.container" class="media-tag is-container">{{ file.container.replace('.', '').toUpperCase() }}</span>
                                <span class="media-tag" :class="{ 'is-unknown': !file.videoCodec }">{{ codecLabel(file.videoCodec) }}</span>
                                <span v-if="file.hasAudio" class="media-tag">
                                    音频 {{ codecLabel(file.audioCodec) }}<template v-if="file.audioTrackCount > 1"> · {{ file.audioTrackCount }} 轨</template>
                                </span>
                                <span v-if="file.subtitleTrackCount" class="media-tag is-soft">字幕 {{ file.subtitleTrackCount }}</span>
                            </div>
                        </li>
                    </ul>
                    <p v-else class="file-meta">还在找可播放的文件，重新扫描或检查目录权限。</p>

                    <div v-if="needsProbe" class="probe-row">
                        <span class="probe-hint">编码还没识别，播放时才会现场探测</span>
                        <TButton size="small" variant="outline" :loading="probingFiles" @click="probeFiles">识别一下</TButton>
                    </div>

                    <div v-if="fileDir" class="file-path-row">
                        <span class="file-dir code-text" :title="fileDir">{{ fileDir }}</span>
                        <TButton size="small" variant="text" class="copy-path-btn" @click="copyFullPath">复制完整路径</TButton>
                    </div>

                    <dl class="side-info">
                        <dt>所属媒体库</dt>
                        <dd>{{ library ? library.name : '未归属' }}</dd>
                        <dt>入库时间</dt>
                        <dd>{{ addedAt }}</dd>
                    </dl>

                    <div class="poster-tools">
                        <span class="tool-label">图片</span>
                        <div class="tool-row">
                            <span class="tool-state" :class="{ 'is-ok': movie.hasPoster }">{{ movie.hasPoster ? '封面就绪' : '缺封面' }}</span>
                            <span class="tool-state" :class="{ 'is-ok': movie.hasFanart }">{{ movie.hasFanart ? '背景就绪' : '缺背景图' }}</span>
                        </div>
                    </div>
                </aside>
            </div>

            <section v-if="!editing && extras.gallery.length" class="movie-gallery">
                <div class="block-head">
                    <div class="block-copy">
                        <h2 class="block-title">剧照</h2>
                        <p class="block-sub">{{ extras.gallery.length }} 张，来自刮削来源；点开看原图</p>
                    </div>
                </div>
                <div class="gallery-strip">
                    <button v-for="(src, index) in extras.gallery" :key="src" type="button" class="gallery-item" @click="openViewer(index)">
                        <img :src="src" :alt="`剧照 ${index + 1}`" loading="lazy" />
                    </button>
                </div>

                <!-- 大图查看交给 TDesign 的 ImageViewer，自带左右箭头、缩略图与缩放；
                     index 受控绑定，点哪张缩略图就定位到哪张，点遮罩也能关 -->
                <ClientOnly>
                    <TImageViewer v-model:visible="viewerVisible" v-model:index="viewerIndex" close-on-overlay :images="extras.gallery" />
                </ClientOnly>
            </section>

            <section v-if="!editing && related.length" class="movie-related">
                <div class="block-head">
                    <div class="block-copy">
                        <h2 class="block-title">{{
                                relatedKind === 'actors' ? '同演员的其他影片' : relatedKind === 'library' && library ? `更多来自「${library.name}」的影片` : '相关推荐'
                            }}</h2>
                        <p v-if="relatedKind === 'actors'" class="block-sub">来自 {{ movie?.actors?.slice(0, 3).join('、') }} 等演员的其他作品</p>
                    </div>
                    <TButton size="small" variant="text" @click="refreshRelated">换一批</TButton>
                </div>
                <div class="related-grid">
                    <MovieCard v-for="item in related" :key="item.id" :item="cardOf(item)" layout="fanart" @open="goMovie" />
                </div>
            </section>

            <!-- 你可能也喜欢：按 系列 → 导演 → 标签 → 年份 分层匹配，跨全部媒体库 -->
            <section v-if="!editing && similar.length" class="movie-related">
                <div class="block-head">
                    <div class="block-copy">
                        <h2 class="block-title">你可能也喜欢</h2>
                        <p class="block-sub">按 系列 · 导演 · 标签 · 年份 依次匹配，跨全部媒体库</p>
                    </div>
                    <TButton size="small" variant="text" @click="refreshRelated">换一批</TButton>
                </div>
                <div class="related-grid">
                    <MovieCard v-for="item in similar" :key="item.id" :item="cardOf(item)" layout="fanart" @open="goMovie" />
                </div>
            </section>
        </div>

        <div v-else-if="pending" class="movie-state">加载中…</div>
        <div v-else class="movie-state">
            <strong>找不到这部影片</strong>
            <p>可能已经被重新扫描或被删除。</p>
            <TButton theme="primary" @click="navigateTo('/library/all')">回到全部影片</TButton>
        </div>

        <ClientOnly>
            <CropDialog v-model:visible="cropVisible" :movie="movie" @cropped="onCropped" />
            <FramePickerDialog v-model:visible="framePickerOpen" :movie="movie" @saved="onFanartSaved" />
        </ClientOnly>

        <!-- 删除确认：从资料区「删除影片」进入，文件删除单独勾选 -->
        <ClientOnly>
            <TDialog
                v-model:visible="deleteDialogVisible"
                header="删除影片"
                theme="danger"
                width="420"
                :confirm-btn="{ content: '删除', theme: 'danger' }"
                :cancel-btn="{ content: '取消' }"
                :confirm-btn-loading="deleting"
                @confirm="deleteMovie"
            >
                <div class="delete-confirm">
                    <p>删除后这条记录会从媒体库移除，无法恢复。</p>
                    <TCheckbox v-model="deleteFiles">同时删除媒体文件与空目录</TCheckbox>
                </div>
            </TDialog>
        </ClientOnly>
    </div>
</template>

<script setup lang="ts">
import MovieCard from '../../components/library/MovieCard.vue'
import CropDialog from '../../components/video/CropDialog.vue'
import FramePickerDialog from '../../components/movie/FramePickerDialog.vue'
import { MessagePlugin } from 'tdesign-vue-next'
import type { FetchOptions } from 'nuxt/app'
import { CheckIcon, HeartFilledIcon, HeartIcon, PlayIcon } from 'tdesign-icons-vue-next'

definePageMeta({
    key: (route) => route.fullPath
})

const route = useRoute()
const movieId = computed(() => String(route.params.id || ''))

const { data, pending, refresh } = await useFetch<{
    movie: MovieListItem
    library: { id: number; name: string; kind: string } | null
    related: MovieListItem[]
    relatedKind?: 'actors' | 'library' | 'sameType'
    similar?: MovieListItem[]
}>('/api/movie/item', { query: computed(() => ({ key: movieId.value })) })

const movie = computed(() => data.value?.movie || null)
const library = computed(() => data.value?.library || null)

/** 文件块只显示所在目录：完整路径末尾就是卡片里的文件名，重复一遍没必要 */
const fileDir = computed(() => {
    const full = movie.value?.filePath || ''
    return full.replace(/[\\/][^\\/]+$/, '')
})

/** 复制完整路径：局域网 http 下 navigator.clipboard 不可用，退回 execCommand 选中文本 */
const copyFullPath = async (): Promise<void> => {
    const full = movie.value?.filePath || ''
    if (!full) return
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(full)
        } else {
            const area = document.createElement('textarea')
            area.value = full
            area.style.position = 'fixed'
            area.style.opacity = '0'
            document.body.appendChild(area)
            area.select()
            const ok = document.execCommand('copy')
            area.remove()
            if (!ok) throw new Error('copy failed')
        }
        MessagePlugin.success('已复制完整路径')
    } catch {
        MessagePlugin.info('复制失败，请检查浏览器剪贴板权限')
    }
}
const related = computed(() => data.value?.related || [])
/** 推荐来源：同演员优先，老数据退回同库 / 同类型桶。标题跟着它走 */
const relatedKind = computed(() => data.value?.relatedKind || 'bucket')
/** 你可能也喜欢：按 系列 → 导演 → 标签 → 年份 分层匹配，跨全部媒体库 */
const similar = computed(() => data.value?.similar || [])

/** 生成封面 / 重新刮削后图片会变，用版本号让浏览器重新取图 */
const imgEpoch = ref(0)
const imgUrl = (item: MovieListItem, name: 'poster' | 'fanart', width: number): string => {
    if (!item) return ''
    const available = name === 'poster' ? item.hasPoster : item.hasFanart
    if (!available) return ''
    return `/api/image/movie?name=${name}&key=${encodeURIComponent(String(item.uid ?? item.id))}&w=${width}&v=${imgEpoch.value}`
}
const posterUrl = computed(() => (movie.value ? imgUrl(movie.value, 'poster', 640) : ''))
const fanartUrl = computed(() => (movie.value ? imgUrl(movie.value, 'fanart', 1600) : ''))

/** 相关推荐卡片：走列表缩略图，别为了一张卡片拉原图 */
const thumbUrl = (item: MovieListItem, name: 'poster' | 'fanart'): string => {
    const available = name === 'poster' ? item.hasPoster : item.hasFanart
    if (!available) return ''
    return `/api/image/movie?name=${name}&key=${encodeURIComponent(String(item.uid ?? item.id))}&thumb=1&v=${imgEpoch.value}`
}

const cardOf = (item: MovieListItem): MovieListItem => ({
    ...item,
    posterSrc: thumbUrl(item, 'poster'),
    fanartSrc: thumbUrl(item, 'fanart')
})

const year = computed(() => {
    const match = /^(\d{4})/.exec(movie.value?.releaseDate || '')
    return match ? match[1] : ''
})

/**
 * hero 里的次要字段（番号 / 日期 / 时长已上移为 meta 行）；
 * 带 search 的字段可点去筛选。
 */
interface InfoRow {
    label: string
    value: string
    searchType?: 'director' | 'series' | 'maker' | 'studio'
    searchKey?: string
}

const detailRows = computed<InfoRow[]>(() => {
    const item = movie.value
    if (!item) return []
    const rows: InfoRow[] = []
    const push = (label: string, value?: string, extra?: Partial<InfoRow>) => {
        if (value) rows.push({ label, value, ...extra })
    }
    push('导演', item.director, { searchType: 'director' })
    push('系列', item.series, { searchType: 'series' })
    push('制作商', item.maker, { searchType: 'maker' })
    push('发行商', item.studio, { searchType: 'studio' })
    return rows
})

/** runtime 可能是「148」也可能是「120分钟」，统一成「xx 分钟」 */
const runtimeText = computed(() => {
    const match = /(\d+)/.exec(movie.value?.runtime || '')
    return match ? `${match[1]} 分钟` : ''
})

const addedAt = computed(() => {
    const value = movie.value?.addedAt
    if (!value) return '—'
    return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value))
})

const formatSize = (bytes: number): string => {
    if (!bytes) return '未知大小'
    const gb = bytes / 1024 / 1024 / 1024
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(bytes / 1024 / 1024).toFixed(0)} MB`
}

/** 时长：探不到时返回空串，模板里据此决定要不要显示分隔点 */
const formatDuration = (seconds: number): string => {
    if (!Number.isFinite(seconds) || seconds <= 0) return ''
    const total = Math.round(seconds)
    const hour = Math.floor(total / 3600)
    const minute = Math.round((total % 3600) / 60)
    return hour ? `${hour} 小时 ${minute} 分` : `${minute} 分钟`
}

interface MediaFileView {
    index: number
    label: string
    fileName: string
    container: string
    size: number
    duration: number
    width: number
    height: number
    bitrate: number
    videoCodec: string
    audioCodec: string
    hasAudio: boolean
    audioTrackCount: number
    subtitleTrackCount: number
    probed: boolean
    probedAt: number
}

/** 分集文件清单：容器 / 编码 / 分辨率来自扫描时写进 item_files 的探测结果 */
const { data: filesData, refresh: refreshFiles } = await useFetch<{ parts: MediaFileView[]; needsProbe: boolean; pending: number }>('/api/movie/files', {
    query: computed(() => ({ key: movieId.value }))
})
const mediaFiles = computed(() => filesData.value?.parts || [])
const needsProbe = computed(() => filesData.value?.needsProbe ?? false)
const probingFiles = ref(false)

/** 详情页的「识别一下」：强制重探这一部，探测完刷新清单 */
const probeFiles = async (): Promise<void> => {
    if (probingFiles.value) return
    probingFiles.value = true
    try {
        const res = await httpPost<{ ok?: boolean; probed?: number }>('/api/movie/probe', { key: movieId.value })
        if (res.ok) MessagePlugin.success(`已识别 ${res.probed} 个文件`)
        else MessagePlugin.error('没读到编码信息，检查 ffprobe 是否可用')
        await refreshFiles()
    } catch {
        MessagePlugin.error('识别失败，稍后再试')
    } finally {
        probingFiles.value = false
    }
}

const play = (): void => {
    if (movie.value) openPlayer({ ...movie.value })
}

/**
 * 收藏：useFetch 的 data 是 shallowRef，直接改 movie.favorite 不触发更新，
 * 所以本地记一份覆盖值，接口成功后同步。
 */
const favoriteOverride = ref<boolean | null>(null)
const favoriteTick = useFavoriteTick()

/*
 * 必须在 computed 里读一下 tick 才能建立依赖：
 * useFetch 的 data 是 shallowRef，改 movie.favorite 本身不会触发重算，
 * 之前的表现就是「收藏/取消后按钮文案不动」。
 */
const isFavorite = computed(() => {
    void favoriteTick.value
    return favoriteOverride.value ?? Boolean(movie.value?.favorite)
})

// 收藏在弹窗里完成；弹窗改完后把本地覆盖值清空，回到读 movie.favorite
watch(favoriteTick, () => {
    favoriteOverride.value = null
})

/*
 * 剧照 / 演员头像：跟着页面一起 SSR 取回来。
 * 之前是挂载后再请求，首屏先渲染没有头像的纯文字标签、拿到数据再换成头像，
 * 高度一变整块内容就往下跳（「刷新后占位不显示，等一下才显示」）。
 */
/* key 直接用路由参数：SSR 与客户端首帧取值完全一致，不依赖 useFetch 的恢复时序，避免 hydration 节点数不匹配 */
const extrasQuery = computed(() => ({ key: movieId.value }))
const { data: extrasData, refresh: refreshExtras } = await useFetch<{
    gallery: string[];
    actors: { name: string; id?: number; canonical?: string; avatar: string; favorite: boolean }[]
}>('/api/movie/extras', {
    query: extrasQuery,
    default: () => ({ gallery: [], actors: [] })
})
const extras = computed(() => extrasData.value || { gallery: [], actors: [] })

/* 演员收藏本地覆盖态：以服务器返回的 favorite 为初始值，点按后用本地 map 做乐观更新 */
const actorFavOverride = ref<Record<number, boolean>>({})
const isActorFav = (actor: { id?: number; favorite: boolean }): boolean =>
    actor.id ? actorFavOverride.value[actor.id] ?? actor.favorite : actor.favorite

/* ---------- 演员跳转 / 收藏 ---------- */
/** 有档案 id 就进演员页；没有就退回按演员筛选（老数据可能还没建档案） */
const actorHref = (actor: { name: string; id?: number }) =>
    actor.id ? `/actor/${actor.id}` : { path: '/library/all', query: { searchType: 'actors', searchKey: actor.name } }

/** 详情页直接切换演员收藏；无档案 id 的老数据跳过 */
const toggleActorFavorite = async (actor: { id?: number; name: string; favorite: boolean }): Promise<void> => {
    if (!actor.id) return
    const current = actorFavOverride.value[actor.id] ?? actor.favorite
    const next = !current
    actorFavOverride.value[actor.id] = next
    try {
        await $fetch('/api/actor/favorite', { method: 'POST', body: { id: actor.id, favorite: next } } as FetchOptions)
        MessagePlugin.success(next ? `已收藏 ${actor.name}` : `已取消收藏 ${actor.name}`)
    } catch {
        actorFavOverride.value[actor.id] = current
        MessagePlugin.error('操作失败，请重试')
    }
}

const plainActorHref = (name: string) => {
    const hit = extras.value.actors.find((actor) => actor.name === name)
    return hit?.id ? `/actor/${hit.id}` : { path: '/library/all', query: { searchType: 'actors', searchKey: name } }
}

/* ---------- 剧照大图 ---------- */
const viewerVisible = ref(false)
const viewerIndex = ref(0)
const openViewer = (index: number): void => {
    viewerIndex.value = index
    viewerVisible.value = true
}

/* ---------- 收藏弹窗 ---------- */
const { open: openFavoriteDialog } = useFavoriteDialog()

/* ---------- 重新刮削的进度 ---------- */
interface ScrapeTaskView {
    stage: string
    progress: number
    status: 'queued' | 'running' | 'success' | 'failure' | 'cancelled'
    error?: string | null
}

const scrapeTask = ref<ScrapeTaskView | null>(null)
let scrapeTimer: ReturnType<typeof setTimeout> | null = null

const stopPolling = (): void => {
    if (scrapeTimer) clearTimeout(scrapeTimer)
    scrapeTimer = null
}

/** 每 1.5s 查一次任务；结束就刷新页面数据，失败提示原因 */
const pollScrape = async (taskId: string): Promise<void> => {
    stopPolling()
    const tick = async (): Promise<void> => {
        const res = await httpGet<ScrapeTaskView>(`/api/task/${taskId}`)
        if (res.error) {
            stopPolling()
            scrapeTask.value = null
            MessagePlugin.error(res.msg || '查不到刮削任务')
            return
        }
        scrapeTask.value = { stage: res.stage || '', progress: Math.min(100, Number(res.progress) || 0), status: res.status, error: res.error }

        if (res.status === 'success') {
            stopPolling()
            scrapeTask.value = null
            imgEpoch.value += 1
            await refresh()
            MessagePlugin.success('重新刮削完成，资料与图片已更新')
            return
        }
        if (res.status === 'failure' || res.status === 'cancelled') {
            stopPolling()
            scrapeTask.value = null
            MessagePlugin.error(res.error || (res.status === 'cancelled' ? '任务已取消' : '重新刮削失败'))
            return
        }
        scrapeTimer = setTimeout(() => void tick(), 1500)
    }
    await tick()
}

/* ---------- 删除 ---------- */
const router = useRouter()
const deleteDialogVisible = ref(false)
/** 默认只摘条目：勾上才连磁盘文件一起删 */
const deleteFiles = ref(false)
const deleting = ref(false)

/** 每次打开都把「删文件」重置成不勾，避免手滑连文件一起删 */
const openDeleteDialog = (): void => {
    deleteFiles.value = false
    deleteDialogVisible.value = true
}

/** 删除影片：成功后回媒体库，列表重新拉一遍 */
const deleteMovie = async (): Promise<void> => {
    const item = movie.value
    if (!item) return
    deleting.value = true
    const res = await httpPost<{ deleted?: number }>('/api/movie/delete', {
        id: String(item.uid ?? item.id),
        deleteFiles: deleteFiles.value
    })
    deleting.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '删除失败')
        return
    }
    deleteDialogVisible.value = false
    MessagePlugin.success(res.msg || '已删除')
    // 列表页是 keepalive 的，靠版本号让它重新拉一次，返回后不会还留着这一条
    useListRevision().value += 1
    const back = (window.history.state as { back?: string | null } | null)?.back
    if (back) router.back()
    else await navigateTo('/library')
}

/** 海报文件缺失（DB 标记过期）时也显示占位，别留个破图 */
const posterBroken = ref(false)
watch(imgEpoch, () => {
    posterBroken.value = false
})

/** 卡片点击：进另一部影片页（不再弹窗） */
const goMovie = (item: MovieListItem): void => {
    void navigateTo(movieLink(item))
}

/**
 * 点标签去「全部影片」按该字段筛选。
 * 用列表页自带的 searchType（genres / actors / maker / releaseDate），
 * 比全局搜索的模糊匹配精确：搜「剧情」不会命中简介里出现这两个字的片子。
 */
const openTag = (searchType: string, searchKey: string): void => {
    if (!searchKey) return
    void navigateTo({ path: '/library/all', query: { searchType, searchKey } })
}

/**
 * 类别 chip 有两种：真类别（剧情、高清）和刮削塞进 genres 的「系列:xxx / 发行商:xxx」。
 * 后者按前缀切出字段名再跳转，点「发行商:prestige」才会搜发行商，而不是拿整串去匹配类别。
 */
const GENRE_PREFIX: Record<string, string> = { 系列: 'series', 导演: 'director', 制作商: 'maker', 发行商: 'studio' }

const openGenre = (genre: string): void => {
    const match = /^([^:：]+)[:：](.+)$/.exec(genre)
    const field = match ? GENRE_PREFIX[match[1].trim()] : ''
    if (match && field) return openTag(field, match[2].trim())
    return openTag('genres', genre)
}

const rescraping = ref(false)
const rescrape = async (): Promise<void> => {
    if (!movie.value) return
    // 会覆盖现有资料与图片，先确认
    const confirmed = await confirmDialog('重新刮削', `重新抓取「${movie.value.code || movie.value.title}」的资料？现有标题、简介、演员与图片会被新结果覆盖。`, '重新刮削')
    if (!confirmed) return
    rescraping.value = true
    const res = await httpPost<{ taskId?: string }>('/api/video/scrape', {
        list: [String(movie.value.uid || movie.value.id)],
        censoredSource: 'multi',
        uncensoredSource: 'multi',
        deleteSourceFolder: false,
        forceRescrape: true,
        source: 'library'
    })
    rescraping.value = false
    if (res.error || !res.taskId) {
        MessagePlugin.error(res.msg || '提交失败')
        return
    }
    scrapeTask.value = { stage: '排队中', progress: 0, status: 'queued' }
    void pollScrape(res.taskId)
}

/* ---------- 页内编辑 ---------- */
const editing = ref(false)
const saving = ref(false)
/** 演员 / 类别 / 导演用标签输入，模型直接是数组，保存时再拼回字符串 */
const form = ref({
    title: '',
    releaseDate: '',
    plot: '',
    actors: [] as string[],
    genres: [] as string[],
    director: [] as string[],
    series: '',
    maker: '',
    studio: ''
})

/* ---------- 编辑面板：背景图上传与剧照管理 ---------- */
const galleryBusy = ref(false)

const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = (): void => resolve(String(reader.result || ''))
        reader.onerror = (): void => reject(reader.error)
        reader.readAsDataURL(file)
    })

/** 从视频取帧的弹窗：拿到的 dataURL 和上传图片走同一条保存路径 */
const framePickerOpen = ref(false)

const openFramePicker = (): void => {
    framePickerOpen.value = true
}

/** 封面 / 背景图：缩略图 + 上传 + 删除，全部即时生效（与剧照一致） */
const posterThumb = ref('')
const fanartThumb = ref('')
const imageBusy = ref(false)

/** 有图才请求缩略图；换图后靠 imgEpoch 打版本号，避免浏览器吃旧缓存 */
const syncImageThumbs = (): void => {
    const item = movie.value
    if (!item) {
        posterThumb.value = ''
        fanartThumb.value = ''
        return
    }
    posterThumb.value = item.hasPoster ? posterImageUrl(item, 200, imgEpoch.value) : ''
    fanartThumb.value = item.hasFanart ? fanartImageUrl(item, 320, imgEpoch.value) : ''
}

watch(movie, () => syncImageThumbs(), { immediate: true })

const onPickFiles = async (files: File[], kind: 'poster' | 'fanart'): Promise<void> => {
    const file = files[0]
    if (!file || imageBusy.value) return
    const item = movie.value
    if (!item) return

    imageBusy.value = true
    try {
        const dataUrl = await readAsDataUrl(file)
        const res = await httpPost('/api/movie/image', { key: item.id, kind, dataUrl })
        if (res.error) {
            MessagePlugin.error(res.msg || '上传失败')
            return
        }
        imgEpoch.value += 1
        await refresh()
        syncImageThumbs()
        MessagePlugin.success(res.msg || '图片已更新')
    } catch {
        MessagePlugin.error('读取图片失败')
    } finally {
        imageBusy.value = false
    }
}

const removeImage = async (kind: 'poster' | 'fanart'): Promise<void> => {
    const item = movie.value
    if (!item || imageBusy.value) return
    imageBusy.value = true
    const res = await httpPost('/api/movie/image-delete', { key: item.id, kind })
    imageBusy.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '删除失败')
        return
    }
    imgEpoch.value += 1
    await refresh()
    syncImageThumbs()
    MessagePlugin.success(res.msg || '已删除')
}

/** 生成背景图已直接落盘：刷新详情，让「生成海报」随 hasFanart 出现 */
const onFanartSaved = async (): Promise<void> => {
    imgEpoch.value += 1
    await refresh()
    await refreshExtras()
}

/** 删除剧照：按当前排序的索引删，成功后刷新缩略图 */
const removeGallery = async (index: number): Promise<void> => {
    const item = movie.value
    if (!item || galleryBusy.value) return
    galleryBusy.value = true
    const res = await httpPost('/api/movie/gallery', { key: item.id, remove: [index] })
    galleryBusy.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '删除失败')
        return
    }
    await refreshExtras()
    MessagePlugin.success('剧照已删除')
}

/** 批量上传剧照：即时生效，不需要走「保存资料」 */
const onGallerySelect = async (files: File[]): Promise<void> => {
    const item = movie.value
    if (!item || !files.length || galleryBusy.value) return
    galleryBusy.value = true
    try {
        const add = await Promise.all(files.map(readAsDataUrl))
        const res = await httpPost('/api/movie/gallery', { key: item.id, add })
        if (res.error) {
            MessagePlugin.error(res.msg || '上传失败')
        } else {
            MessagePlugin.success('剧照已上传')
            await refreshExtras()
        }
    } catch {
        MessagePlugin.error('读取图片失败')
    }
    galleryBusy.value = false
}

const startEdit = (): void => {
    const item = movie.value
    if (!item) return
    form.value = {
        title: item.title || '',
        releaseDate: item.releaseDate || '',
        plot: item.plot || '',
        actors: [...(item.actors || [])],
        genres: [...(item.genres || [])],
        director: splitTags(item.director || ''),
        series: item.series || '',
        maker: item.maker || '',
        studio: item.studio || ''
    }
    editing.value = true
}

const cancelEdit = (): void => {
    editing.value = false
}

/** 逗号、顿号、竖线都当分隔符，手输习惯不一样 */
const splitTags = (value: string): string[] =>
    value
        .split(/[,，、|]/)
        .map((part) => part.trim())
        .filter(Boolean)

const saveEdit = async (): Promise<void> => {
    const item = movie.value
    if (!item) return
    saving.value = true
    const res = await httpPost('/api/movie/edit', {
        info: {
            id: item.id,
            uncensored: item.uncensored,
            title: form.value.title.trim(),
            releaseDate: form.value.releaseDate.trim(),
            plot: form.value.plot.trim(),
            actors: form.value.actors,
            genres: form.value.genres,
            // NFO 里导演是单个字段，多位导演用顿号连起来
            director: form.value.director.join('、'),
            series: form.value.series.trim(),
            maker: form.value.maker.trim(),
            studio: form.value.studio.trim(),
        }
    })
    saving.value = false
    if (res.error) {
        MessagePlugin.error(res.msg || '保存失败')
        return
    }
    editing.value = false
    // 换图后要带版本号重新拉图，否则浏览器还缓存着旧的
    imgEpoch.value += 1
    await refresh()
    await refreshExtras()
    MessagePlugin.success('资料已更新')
}

/* ---------- 生成海报 / 生成背景图 ---------- */
const cropVisible = ref(false)
/** 有背景图才谈得上裁海报：没有的话弹窗里只会是一张空白 */
const hasFanart = computed(() => Boolean(movie.value?.hasFanart))
const onCropped = async (): Promise<void> => {
    imgEpoch.value += 1
    await refresh()
}

/** 换一批：接口每次随机返回同库的其他影片 */
const refreshRelated = async (): Promise<void> => {
    await refresh()
}

// 离开页面就停掉轮询，避免后台一直查任务
onBeforeUnmount(stopPolling)

/*
 * 标签页标题用影片名（没有名字才退番号 / 原文件名）。
 * 以前是「番号 · 影片」，浏览器标签上永远看不到片名，几十个标签分不清谁是谁；
 * 站点名由 app.vue 的 titleTemplate 统一追加，这里不要重复拼。
 */
useHead({
    title: () => {
        const item = movie.value
        if (!item) return '影片详情'
        return item.title?.trim() || item.code || item.fileName || '影片详情'
    }
})
</script>

<style scoped>
.movie-page {
    min-height: 100%;
}

.movie-shell {
    display: flex;
    flex-direction: column;
    gap: 22px;
    width: 100%;
    /* 和其他页面共用同一个版心：1600（含左右边距），居中 */
    max-width: var(--app-page-max);
    margin: 0 auto;
    padding: 20px 16px 40px;
}

/* ---------- 顶部：图资分离 hero ---------- */
/* 与下方 movie-cols 共用同一条分割线：左 1fr 图片、右 500px 资料，
   右列与「文件」列上下对齐，两条区块的竖缝完全重合；
   手机端 1080px 断点改为上下堆叠。 */
.movie-hero {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 500px;
    width: 100%;
    max-width: var(--app-page-max);
    margin: 0 auto;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: 16px;
    background: var(--app-surface-raised);
    box-shadow: var(--app-shadow-md);
}

/* 图片列：占左 1fr，contain 完整显示（永不裁切），
   深色底承接 contain 留出的空隙，影院黑边质感 */
.hero-media {
    position: relative;
    grid-column: 1;
    grid-row: 1;
    display: grid;
    min-height: clamp(400px, 32vw, 480px);
    place-items: center;
    overflow: hidden;
    border-right: 1px solid var(--app-line);
    background: linear-gradient(160deg, var(--app-sidebar) 0%, var(--app-sidebar-soft) 100%);
}

/* cover 铺满整列，不留黑边 */
.hero-shot {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

/* 与列表卡片的占位同一套：斜纹底 + 次要色文字，别用大红大绿提醒「你缺图」 */
.hero-shot-empty {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    background: repeating-linear-gradient(135deg, var(--app-sidebar-soft) 0 12px, var(--app-sidebar) 12px 24px);
    color: rgb(255 255 255 / 42%);
    font-size: 13px;
    letter-spacing: 0.06em;
    user-select: none;
}

/* 播放按钮：悬停在图片上才浮出，平时完全不挡画面 */
.stage-play {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    width: 62px;
    height: 62px;
    padding: 0;
    border: 1px solid rgb(255 255 255 / 65%);
    border-radius: 50%;
    background: rgb(8 12 14 / 46%);
    color: #fff;
    cursor: pointer;
    place-items: center;
    transform: translate(-50%, -50%);
    backdrop-filter: blur(5px);
    opacity: 0;
    transition: opacity 0.18s ease, background 0.16s ease, transform 0.16s ease;
}

.hero-media:hover .stage-play,
.stage-play:focus-visible {
    opacity: 1;
}

.stage-play:hover {
    background: var(--app-gold);
    transform: translate(-50%, -50%) scale(1.06);
}

.stage-play:focus-visible {
    outline: 2px solid #f0c77f;
    outline-offset: 3px;
}

.stage-play svg {
    width: 30px;
    height: 30px;
}

/* 资料面板：实色背景、主题配色，跟图片零叠压 */
.hero-panel {
    display: flex;
    grid-column: 2;
    grid-row: 1;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
    padding: 28px 32px;
    background: var(--app-surface-raised);
}

.panel-head {
    display: flex;
    align-items: flex-start;
    gap: 16px;
}

/* 封面降级为身份小卡，跟标题并排 */
.panel-poster {
    position: relative;
    flex: 0 0 84px;
    width: 84px;
    aspect-ratio: 2 / 3;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-soft);
}

.panel-poster img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.poster-fallback {
    display: grid;
    place-items: center;
    height: 100%;
    color: var(--app-faint);
    font-family: var(--font-display);
    font-size: 28px;
    font-weight: 700;
}

.panel-title {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
}

.hero-code {
    margin: 0;
    color: var(--app-gold);
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.06em;
}

.hero-title {
    display: -webkit-box;
    overflow: hidden;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.12;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    margin: 5px 0 0 0;
}

.hero-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    color: var(--app-muted);
    font-size: 13px;
}

.meta-link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-decoration: underline;
    text-decoration-color: rgb(230 181 103 / 45%);
    text-underline-offset: 3px;
    transition: color 0.16s ease;
}

.meta-link:hover {
    color: var(--app-gold);
}

/* 评分：金色星标 + 数字，没抓到评分时不占位 */
.hero-score {
    color: var(--app-gold);
    font-weight: 600;
}

.meta-link:focus-visible {
    outline: 2px solid var(--app-gold);
    outline-offset: 2px;
}

.hero-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: -2px;
}

.hero-tag {
    padding: 3px 9px;
    border: 1px solid var(--app-line);
    border-radius: 6px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.5;
}

.hero-tag.is-green {
    border-color: rgb(88 143 134 / 45%);
}

.hero-tag.is-cyan {
    border-color: rgb(83 132 163 / 45%);
}

.hero-tag.is-amber {
    border-color: var(--app-gold-line);
    color: var(--app-gold);
}

/* 播放按钮：图标与文字之间留一点呼吸，三角比实心圆更轻 */
.play-primary :deep(.t-button__text) {
    gap: 8px;
}

/* Popconfirm 的内容被 teleport 到 body，scoped 样式够不到，用 :global */
:global(.delete-confirm) {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 240px;
}

:global(.delete-confirm p) {
    margin: 0;
    color: var(--app-muted);
    font-size: 12px;
    line-height: 1.6;
}

/* 勾选项文字跟说明同号，不然一行大一行小 */
:global(.delete-confirm .t-checkbox__label) {
    color: var(--app-ink-soft);
    font-size: 12px;
}

.play-primary :deep(.t-icon) {
    font-size: 16px;
}

.hero-actions {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 10px;
    margin-top: 2px;
}

.hero-actions :deep(.t-button) {
    flex: 1;
    min-width: 0;
}

/* ---------- 导演 / 系列 / 制作商 / 发行商：两列小网格 ---------- */
.hero-detail {
    display: grid;
    gap: 10px 22px;
    margin: 4px 0 0;
    padding-top: 14px;
    border-top: 1px solid var(--app-line);
}

.detail-cell {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
    font-size: 13px;
}

.detail-cell dt {
    flex: none;
    color: var(--app-faint);
    font-size: 12px;
}

.detail-cell dd {
    margin: 0;
    overflow: hidden;
    color: var(--app-ink-soft);
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* 资料字段可点去筛选：文字保持原色，hover 时提亮 */
.info-link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    text-decoration: underline;
    text-decoration-color: rgb(230 181 103 / 45%);
    text-underline-offset: 3px;
    cursor: pointer;
    transition: color 0.16s ease;
}

.info-link:hover {
    color: var(--app-gold);
}

.info-link:focus-visible {
    outline: 2px solid var(--app-gold);
    outline-offset: 2px;
}

/* ---------- 简介卡片内的演员区 ---------- */
.info-actors {
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid var(--app-line);
}

.info-subtitle {
    margin: 0 0 10px;
    color: var(--app-faint);
    font-size: 12px;
    font-weight: 600;
}

.info-actors-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 6px;
}

/* 演员：带头像的胶囊，头像 72px，名字跟着走 */
.actor-chip {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 3px 10px 3px 3px;
    color: var(--app-muted);
    font-size: 11px;
    cursor: pointer;
}

.actor-face-wrap {
    position: relative;
    display: block;
}

.actor-face-chip {
    display: block;
    color: inherit;
    text-decoration: none;
}

.actor-face-chip:hover {
    color: var(--app-ink);
}

/* 无头像的纯文字演员链接，保持行内排布 */
.actor-face-chip.is-plain {
    display: inline-flex;
    align-items: center;
    padding: 3px 6px;
}

.chip-name-row {
    display: inline-flex;
    align-items: center;
    gap: 4px;
}

/* 收藏角标：压在头像底部居中，类似抖音头像上的关注按钮；已收藏为白圈对号 */
.chip-fav {
    position: absolute;
    left: 50%;
    bottom: -9px;
    transform: translateX(-50%);
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 1px solid rgba(255, 255, 255, 0.35);
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.66);
    color: #fff;
    cursor: pointer;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    transition: transform 0.15s ease, background 0.15s ease, color 0.15s ease;
}

.chip-fav svg {
    width: 13px;
    height: 13px;
}

.chip-fav:hover {
    transform: translateX(-50%) scale(1.08);
}

.chip-fav:active {
    transform: translateX(-50%) scale(0.94);
}

.chip-fav.is-fav {
    border-color: #ba7f2a66;
    background: #fff;
    color: #ba7f2a;
}

.actor-face {
    position: relative;
    display: grid;
    width: 72px;
    height: 72px;
    overflow: hidden;
    border-radius: 50%;
    background: var(--app-gold-soft);
    color: var(--app-gold-ink);
    font-size: 11px;
    font-weight: 600;
    place-items: center;
}

.actor-face img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.hero-progress {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 4px;
    color: var(--app-muted);
    font-size: 12px;
}

.hero-progress-stage {
    min-width: 96px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.hero-progress-track {
    position: relative;
    flex: 1;
    max-width: 320px;
    height: 4px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--app-line);
}

.hero-progress-track i {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: inherit;
    background: var(--app-gold);
    transition: width 0.3s ease;
}

.hero-progress em {
    font-variant-numeric: tabular-nums;
}

/* ---------- 信息区 ---------- */
.movie-cols {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 500px;
    gap: 18px;
    max-width: var(--app-page-max);
    width: 100%;
    margin: 0 auto;
}

.movie-info,
.movie-side {
    padding: 20px 22px;
}

.block-title {
    margin: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 600;
}

.plot {
    margin: 12px 0 18px;
    color: var(--app-ink-soft);
    font-size: 13px;
    line-height: 1.75;
}

.plot.is-empty {
    color: var(--app-faint);
}

.genres {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding-top: 14px;
    border-top: 1px solid var(--app-line);
}

.genre-chip {
    max-width: 260px;
    overflow: hidden;
    padding: 3px 9px;
    text-overflow: ellipsis;
    white-space: nowrap;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 11px;
}

/* 剧照：白色卡片内的小尺寸网格，自动换行铺满行宽 */
.movie-gallery {
    padding: 20px 22px;
    width: 100%;
    max-width: var(--app-page-max);
    margin: 0 auto;
    border: 1px solid var(--app-line);
    border-radius: 16px;
    background: var(--app-surface-raised);
    box-shadow: var(--app-shadow-md);
}

.gallery-strip {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 10px;
}

.gallery-item {
    padding: 0;
    background: none;
    cursor: zoom-in;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-soft);
}

.gallery-item img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.25s ease;
}

.gallery-item:hover img {
    transform: scale(1.03);
}

/* 类别 chip 可点，hover 时给「可点」的回馈 */
.genre-chip.is-link {
    cursor: pointer;
    text-decoration: none;
    transition: border-color 0.16s ease, color 0.16s ease;
}

.genre-chip.is-link:hover {
    border-color: var(--app-gold);
    color: var(--app-ink);
}

/* 影片管理：维护操作与删除统一收在这里，阅读区不被低频操作打断 */
/* 面板底部页脚：和上面的阅读内容拉开一条细线，但不要做成独立卡片 */
.manage-bar {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: auto;
    padding-top: 16px;
    border-top: 1px solid var(--app-line);
}

.manage-label {
    color: var(--app-faint);
    font-size: 11px;
}

.manage-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.file-path-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 12px 0 4px;
    min-width: 0;
}

.file-dir {
    min-width: 0;
    overflow: hidden;
    color: var(--app-ink-soft);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.copy-path-btn {
    flex: none;
    padding: 0 4px;
    font-size: 11px;
}

.file-meta {
    margin: 0;
    color: var(--app-faint);
    font-size: 11px;
}

/* ---------- 文件块：按分集列出容器 / 编码 / 分辨率 ---------- */
.block-head.is-tight {
    margin-bottom: 8px;
}

.file-count {
    flex: none;
    color: var(--app-faint);
    font-size: 11px;
}

.file-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.file-item {
    padding: 8px 10px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-soft);
}

.file-row {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
}

.file-label {
    flex: none;
    color: var(--app-ink-soft);
    font-size: 12px;
    font-weight: 600;
}

.file-name {
    min-width: 0;
    overflow: hidden;
    color: var(--app-muted);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.file-item .file-meta {
    margin-top: 3px;
}

.file-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 6px;
}

/* 容器用金色标出来（和强调色一致），编码标签保持安静 */
.media-tag {
    padding: 1px 6px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    color: var(--app-ink-soft);
    font-size: 11px;
    line-height: 1.7;
}

.media-tag.is-container {
    border-color: var(--app-gold-line);
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
    font-family: var(--font-mono);
    letter-spacing: 0.04em;
}

.media-tag.is-unknown {
    border-style: dashed;
    color: var(--app-faint);
}

.media-tag.is-soft {
    border-style: dashed;
    color: var(--app-muted);
}

.probe-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 10px;
}

.probe-hint {
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.5;
}

.side-info {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    gap: 7px 10px;
    margin: 16px 0 0;
    padding-top: 14px;
    border-top: 1px solid var(--app-line);
    font-size: 12px;
}

.side-info dt {
    color: var(--app-faint);
}

.side-info dd {
    margin: 0;
    color: var(--app-ink-soft);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.poster-tools {
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid var(--app-line);
}

.tool-label {
    color: var(--app-faint);
    font-size: 11px;
}

.tool-row {
    display: flex;
    gap: 6px;
    margin-top: 8px;
}

.tool-state {
    padding: 3px 8px;
    border: 1px solid var(--app-line);
    border-radius: 6px;
    color: var(--app-faint);
    font-size: 11px;
}

.tool-state.is-ok {
    border-color: var(--app-gold-line);
    color: #7a4e0a;
}

/* ---------- 页内编辑 ---------- */
/*
 * 编辑卡片直接占掉 hero 的位置（hero 用 v-if 让位），
 * 所以这里给它和 hero 同一档的宽度与留白，不要出现「换页」的断裂感。
 */
.edit-panel {
    width: 100%;
    max-width: var(--app-page-max);
    margin: 0 auto;
    padding: 22px 24px 26px;
}

.edit-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 20px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--app-line);
}

.edit-head-copy {
    min-width: 0;
}

/* 窄屏上这段说明会把标题和按钮挤成一团，直接收起来（资料本身已经够长） */
@media (max-width: 720px) {
    .edit-head p {
        display: none;
    }
}

/* 操作组：头部与旧版底部共用，现在只在头部出现 */
.edit-head .edit-actions {
    flex: none;
    padding: 0;
    border: 0;
    margin: 0;
}

.edit-head p {
    margin: 4px 0 0;
    color: var(--app-muted);
    font-size: 12px;
}

.edit-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px 18px;
    padding: 18px 0 4px;
}

.edit-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 13px;
}

/* 封面 / 背景图：左边是当前那张的缩略图，右边说明与操作 */
.edit-images {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    margin-top: 2px;
}

.edit-image {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-soft);
}

.edit-image-thumb {
    display: grid;
    flex: none;
    place-items: center;
    width: 56px;
    height: 78px;
    overflow: hidden;
    border-radius: var(--app-radius-sm);
    background: repeating-linear-gradient(135deg, var(--app-surface) 0 8px, var(--app-surface-soft) 8px 16px);

    img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    /* 背景图是横版，缩略图也横过来，别把宽图塞进竖框 */

    &.is-wide {
        width: 104px;
        height: 62px;
    }

    em {
        color: var(--app-faint);
        font-size: 10.5px;
        font-style: normal;
        letter-spacing: 0.04em;
    }
}

/* 宽屏时「说明在左、操作在右」把整行填满，别让两个按钮挤在缩略图旁边孤零零的 */
.edit-image-body {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-width: 0;
}

@media (max-width: 720px) {
    .edit-image-body {
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
    }
}

.edit-image-title {
    color: var(--app-ink-soft);
    font-size: 12px;
    font-weight: 600;

    em {
        display: block;
        margin: 2px 0 0;
        color: var(--app-faint);
        font-size: 11px;
        font-style: normal;
        font-weight: 400;
    }
}

.edit-image-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.edit-field > span {
    color: var(--app-muted);
    font-weight: 600;
}

.edit-field em {
    margin-left: 6px;
    color: var(--app-faint);
    font-size: 11px;
    font-style: normal;
    font-weight: 400;
}

.edit-field.is-wide {
    grid-column: 1 / -1;
}

.edit-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 16px;
    border-top: 1px solid var(--app-line);
}

/* 编辑面板里的文件选择框：原生控件收窄成一行 */
.file-input {
    width: 100%;
    padding: 6px 8px;
    border: 1px dashed var(--app-line-strong);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 12px;
    cursor: pointer;
}

.file-input::file-selector-button {
    margin-right: 10px;
    padding: 4px 12px;
    border: 1px solid var(--app-line-strong);
    border-radius: var(--app-radius-sm);
    background: var(--app-surface-raised);
    color: var(--app-ink-soft);
    cursor: pointer;
}

.file-input::file-selector-button:hover {
    border-color: var(--app-gold);
    color: var(--app-gold);
}

.upload-hint {
    margin: 6px 0 0;
    color: var(--app-faint);
    font-size: 11px;
}

.upload-hint.is-ok {
    color: var(--app-gold);
}

/* ---------- 编辑面板：剧照管理 ---------- */
.gallery-manage {
    margin-top: 4px;
    padding-top: 14px;
    border-top: 1px solid var(--app-line);
}

.gallery-manage-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 10px;
}

.gallery-manage-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 10px;
}

.gallery-manage-item {
    position: relative;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-soft);
}

.gallery-manage-item img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

/* 删除按钮：右上角小圆点，悬停显眼 */
.gallery-remove {
    position: absolute;
    top: 6px;
    right: 6px;
    display: grid;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: rgb(8 12 14 / 62%);
    color: #fff;
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    place-items: center;
    transition: background 0.16s ease;
}

.gallery-remove:hover {
    background: var(--app-danger);
}

/* ---------- 相关推荐 ---------- */
.movie-related {
    max-width: var(--app-page-max);
    width: 100%;
    margin: 0 auto;
}

.block-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 12px;
}

.block-copy {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
}

.block-sub {
    margin: 0;
    color: var(--app-faint);
    font-size: 11px;
    line-height: 1.6;
}

/*
 * 固定 8 列（而不是 auto-fill）：接口固定返回 8 条，auto-fill 在 1440 下算成 7 列，
 * 会剩一张单独换行。8 / 4 / 2 三档都能整除 8 条，任何宽度都不会出现半行。
 */
.related-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 14px;
}

.movie-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 96px 20px;
    color: var(--app-muted);
    text-align: center;
}

.movie-state strong {
    color: var(--app-ink);
    font-size: 15px;
}

.movie-state p {
    margin: 0 0 10px;
    font-size: 12px;
}

/* 推荐固定返回 8 条，只使用 8 / 4 / 2 列，任何断点都不会留下半行。 */
@media (max-width: 1280px) {
    .related-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}

@media (max-width: 1080px) {
    .movie-cols {
        grid-template-columns: minmax(0, 1fr);
    }

    .movie-side {
        order: 2;
    }

    /* 手机/平板：hero 与资料区同步单列。图片限高完整显示，资料落在实色面板 */
    .movie-hero {
        grid-template-columns: minmax(0, 1fr);
    }

    .hero-media,
    .hero-panel {
        grid-column: auto;
        grid-row: auto;
    }

    .hero-media {
        min-height: 0;
        border-left: 0;
        border-bottom: 1px solid var(--app-line);
    }

    .hero-shot {
        width: 100%;
        height: auto;
        max-height: min(110vw, 520px);
    }

    /* 触屏没有 hover，且按钮会一直挡在图中央，隐藏（面板里有播放按钮） */
    .stage-play {
        display: none;
    }

    .hero-panel {
        padding: 18px 20px;
    }
}

@media (max-width: 1024px) {
    .edit-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@media (max-width: 900px) {
    .movie-shell {
        padding: 0 0 30px;
    }

    .movie-hero,
    .movie-info,
    .movie-side,
    .movie-gallery {
        border-right: 0;
        border-left: 0;
        border-radius: 0;
    }

    .movie-related {
        padding: 0 16px;
    }
}

@media (max-width: 768px) {
    .panel-poster {
        flex-basis: 92px;
        width: 92px;
    }

    .hero-title {
        font-size: 16px;
    }

    .hero-detail {
        grid-template-columns: minmax(0, 1fr);
    }

    .movie-cols {
        padding: 0;
    }

    .related-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
    }

    .edit-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 380px) {
    .panel-poster {
        flex-basis: 76px;
        width: 76px;
    }

    .hero-title {
        font-size: 14px;
    }

    .hero-actions {
        flex-wrap: wrap;
    }

    .hero-actions :deep(.t-button) {
        flex: 1 1 100%;
    }
}

.t-upload :deep(.t-upload__card-container) {
    width: 160px;
    height: 89px;
}
</style>
