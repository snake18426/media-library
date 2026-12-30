<!-- 演员资料页：独立页面（不是弹窗），资料可编辑，下面是该演员（含别名）的作品。 -->
<template>
    <div class="page-shell actor-page">
        <div v-if="!detail" class="empty-state">
            <strong>找不到这位演员</strong>
            <p>可能名字拼写不一致，回演员列表再选一次。</p>
        </div>

        <template v-else>
            <!-- 桌面端：头像面板 + 资料卡并排；窄屏自动上下堆叠 -->
            <div class="actor-top">
                <section class="actor-hero surface-panel">
                <span class="hero-face" :class="{ 'is-empty': !avatarPreview }" :title="editing ? '点击更换头像' : ''" @click="editing && pickAvatar()">
                    <img v-if="avatarPreview" :src="avatarPreview" :alt="detail.name" />
                    <template v-else>{{ detail.name.slice(0, 1) }}</template>
                    <em v-if="editing" class="face-hint">换头像</em>
                </span>
                <button type="button" class="hero-fav" :class="{ 'is-fav': favorite }" @click="toggleFavorite">
                    <HeartFilledIcon v-if="favorite" />
                    <HeartIcon v-else />
                    {{ favorite ? '已收藏' : '收藏' }}
                </button>
                    <TUpload
                        ref="avatarUpload"
                        theme="custom"
                        class="avatar-input"
                        :auto-upload="false"
                        accept="image/*"
                        :size-limit="{ size: 4, unit: 'MB', message: '头像不能超过 4MB' }"
                        @select-change="onAvatarSelect"
                    />

                    <div class="hero-copy">
                        <h1 class="hero-name">{{ detail.name }}</h1>
                        <p class="hero-meta">
                            {{ detail.total }} 部作品
                            <span v-if="form.aliases.length">· {{ form.aliases.length }} 个别名</span>
                            <span v-if="detail.profile?.distinct" class="hero-tag" title="人工确认过：和同名的那位不是同一个人，自动合并不会碰这条档案">独立档案</span>
                        </p>

                    <!-- 补全进度：和重新刮削同一条样式语言 -->
                    <div v-if="enriching" class="hero-progress">
                        <span class="hero-progress-stage">{{ enrichStage }}</span>
                        <span class="hero-progress-track"><i :style="{ width: `${enrichProgress}%` }" /></span>
                        <em>{{ enrichProgress }}%</em>
                    </div>
                    </div>
                </section>

                <!-- 默认只读展示，点「编辑资料」才出表单，和影片详情一致 -->
                <section v-if="!editing" class="surface-panel actor-view">
                    <div class="block-head">
                        <div class="block-copy">
                            <h2 class="block-title">资料</h2>
                            <p class="block-sub">生日、身高、三围等；别名会把同一人的不同写法归并到这位演员。</p>
                        </div>
                        <div class="head-actions">
                            <TButton theme="primary" size="small" @click="startEdit">编辑资料</TButton>
                            <TButton variant="outline" size="small" :loading="enriching" :title="`当前补全源：${actorSourceLabel}（在 控制台 → 刮削设置 → 多源抓取 切换）`" @click="enrich">从 {{ actorSourceLabel }} 补全</TButton>
                            <TButton variant="text" size="small" @click="openMerge">合并演员</TButton>
                        </div>
                    </div>
                    <dl class="view-grid">
                        <div v-for="row in viewRows" :key="row.label" class="view-row">
                            <dt>{{ row.label }}</dt>
                            <dd>
                                <span v-if="row.chips" class="chip-list">
                                    <span v-for="chip in row.chips" :key="chip" class="chip">{{ chip }}</span>
                                </span>
                                <template v-else>{{ row.value }}</template>
                            </dd>
                        </div>
                    </dl>
                    <div v-if="bioText" class="bio-block">
                        <span class="bio-label">简介</span>
                        <p class="bio-text">{{ bioText }}</p>
                    </div>
                    <p v-if="!viewRows.length" class="view-empty">还没有填写资料，点右上角「编辑资料」补上，或点「从 {{ actorSourceLabel }} 补全」抓取。</p>
                </section>

                <section v-if="editing" class="surface-panel actor-form">
                    <div class="block-head">
                        <div class="block-copy">
                            <h2 class="block-title">编辑资料</h2>
                            <p class="block-sub">别名会把同一人的不同写法归并到这位演员。</p>
                        </div>
                        <div class="head-actions">
                            <TButton v-if="avatarPreview" variant="outline" size="small" @click="removeAvatar">移除头像</TButton>
                        </div>
                    </div>

                    <label class="field is-wide">
                        <span>别名<em>回车添加</em></span>
                        <TTagInput v-model="form.aliases" placeholder="输入别名后回车" />
                    </label>

                    <div class="field-grid">
                        <label class="field"><span>生日</span>
                            <TInput v-model="form.birthday" placeholder="1988-03-08" />
                        </label>
                        <label class="field"><span>星座</span>
                            <TInput v-model="form.zodiac" placeholder="双鱼座" />
                        </label>
                        <label class="field"><span>身高 cm</span>
                            <TInput v-model="form.height" type="number" />
                        </label>
                        <label class="field"><span>罩杯</span>
                            <TInput v-model="form.cup" placeholder="E" />
                        </label>
                        <label class="field"><span>胸围 cm</span>
                            <TInput v-model="form.bust" type="number" />
                        </label>
                        <label class="field"><span>腰围 cm</span>
                            <TInput v-model="form.waist" type="number" />
                        </label>
                        <label class="field"><span>臀围 cm</span>
                            <TInput v-model="form.hips" type="number" />
                        </label>
                        <label class="field"><span>出生地</span>
                            <TInput v-model="form.birthplace" />
                        </label>
                        <label class="field"><span>出道</span>
                            <TInput v-model="form.debut" />
                        </label>
                    </div>
                    <label class="field is-wide"><span>爱好</span>
                        <TInput v-model="form.hobby" />
                    </label>
                    <label class="field is-wide is-inline">
                        <span>独立档案<em>同名不同人时打开，自动合并会跳过这条</em></span>
                        <TSwitch v-model="form.distinct" />
                    </label>
                    <label class="field is-wide">
                        <span>特征<em>回车添加，例如 美人 / 肤白</em></span>
                        <TTagInput v-model="form.feature" placeholder="输入特征后回车" />
                    </label>
                    <label class="field is-wide">
                        <span>简介</span>
                        <TTextarea v-model="form.bio" :autosize="{ minRows: 4, maxRows: 12 }" placeholder="人物介绍，一般从 JavRate 自动带入" />
                    </label>

                    <div class="form-actions">
                        <TButton variant="outline" @click="cancelEdit">取消</TButton>
                        <TButton theme="primary" :loading="saving" @click="save">保存资料</TButton>
                    </div>
                </section>
            </div>
            <section v-if="detail.works.length" class="surface-panel actor-works">
                <div class="block-head works-head">
                    <div class="block-copy">
                        <h2 class="block-title">作品</h2>
                        <p class="block-sub">{{ detail.works.length }} 部（含别名作品）</p>
                    </div>
                    <div class="view-switch" role="group" aria-label="作品卡片展示方式">
                        <button type="button" :class="{ 'is-active': worksLayout === 'poster' }" title="以封面海报展示" @click="setWorksLayout('poster')">
                            <PanoramaVerticalIcon />
                            <span class="view-label">竖版</span>
                        </button>
                        <button type="button" :class="{ 'is-active': worksLayout === 'fanart' }" title="以背景图展示" @click="setWorksLayout('fanart')">
                            <PanoramaHorizontalIcon />
                            <span class="view-label">横版</span>
                        </button>
                    </div>
                </div>
                <!-- 和详情页「更多来自」同一套卡片；横版用背景图，列数跟着变 -->
                <div class="related-grid" :class="`is-${worksLayout}`">
                    <div v-for="work in pagedWorks" :key="work.id" class="work-cell">
                        <!-- 左上角：发行年份 -->
                        <span v-if="workYear(work)" class="work-year">{{ workYear(work) }}</span>
                        <MovieCard :item="cardOf(work)" :layout="worksLayout" @open="goWork" />
                        <!-- 扫描按名字连人，同名就会连错：这里把这条关联拆出来（右上角） -->
                        <button type="button" class="work-detach" title="这部不是她 → 移出到新演员" @click.stop="openDetach(work)">
                            <LinkUnlinkIcon />
                            <span>移出</span>
                        </button>
                    </div>
                </div>
                <div v-if="detail.works.length > pageSize" class="works-pager">
                    <TPagination v-model="page" :total="detail.works.length" :page-size="pageSize" :show-jumper="false" />
                </div>
            </section>
        </template>

        <!-- 补全确认：源站只有同名的一页时，先让人看一眼再写 -->
        <ClientOnly>
            <TDialog v-model:visible="previewOpen" header="确认补全资料" width="560" :footer="false">
                <div class="merge-body">
                    <div v-if="previewWarnings.length" class="preview-warn">
                        <p v-for="warning in previewWarnings" :key="warning">⚠ {{ warning }}</p>
                    </div>

                    <div class="preview-top">
                        <span class="preview-avatar">
                            <img v-if="previewAvatar" :src="previewAvatar" alt="抓到的头像" />
                            <em v-else>无头像</em>
                        </span>
                        <div class="preview-copy">
                            <p class="preview-name">{{ preview?.name || '—' }}</p>
                            <p class="preview-sub">
                                {{ preview?.aliases?.length || 0 }} 个别名
                                <span v-if="preview?.renamed"> · 应用后会改名</span>
                                <span v-if="preview?.hits"> · 站点 {{ preview.hits }} 条结果</span>
                            </p>
                        </div>
                    </div>

                    <div v-if="preview?.aliases?.length" class="preview-aliases">
                        <span class="preview-aliases-label">别名</span>
                        <span v-for="alias in preview.aliases" :key="alias" class="preview-alias">{{ alias }}</span>
                    </div>
                    <dl class="preview-grid">
                        <dt>生日</dt>
                        <dd>{{ preview?.birthday || '—' }}</dd>
                        <dt>星座</dt>
                        <dd>{{ preview?.zodiac || '—' }}</dd>
                        <dt>身高</dt>
                        <dd>{{ preview?.height ? `${preview.height}cm` : '—' }}</dd>
                        <dt>罩杯</dt>
                        <dd>{{ preview?.cup || '—' }}</dd>
                        <dt>三围</dt>
                        <dd>{{ [preview?.bust, preview?.waist, preview?.hips].filter(Boolean).join(' / ') || '—' }}</dd>
                        <template v-if="preview?.birthplace">
                            <dt>出生地</dt>
                            <dd>{{ preview.birthplace }}</dd>
                        </template>
                        <template v-if="preview?.hobby">
                            <dt>爱好</dt>
                            <dd>{{ preview.hobby }}</dd>
                        </template>
                        <dt>特征</dt>
                        <dd>{{ preview?.feature?.length ? preview.feature.join('、') : '—' }}</dd>
                    </dl>
                    <p v-if="preview?.bio" class="preview-bio">{{ preview.bio }}</p>

                    <label v-if="preview?.hasAvatar" class="preview-check">
                        <TCheckbox v-model="previewIncludeAvatar" />
                        <span>同时使用这张头像</span>
                    </label>

                    <div class="merge-actions">
                        <TButton variant="outline" :loading="previewApplying" @click="resolvePreview(false)">放弃</TButton>
                        <TButton theme="primary" :loading="previewApplying" @click="resolvePreview(true)">应用到档案</TButton>
                    </div>
                </div>
            </TDialog>
        </ClientOnly>

        <!-- 移出关联：把这部影片从当前演员名下拆走 -->
        <ClientOnly>
            <TDialog v-model:visible="detachOpen" header="移出这部影片" width="520" :footer="false">
                <div class="merge-body">
                    <p class="merge-lead">
                        把「<b>{{ detachItem?.code || detachItem?.title }}</b>」从「<b>{{ detail?.name }}</b>」名下移出。
                        <b>必须换一个名字</b>：名字不变的话，下次按名字同步又会归回到这位。
                        填库里已有的名字会直接改挂过去。
                    </p>
                    <TInput v-model="detachName" :placeholder="`新名字，不能还是「${detail?.name || ''}」`" clearable />
                    <p class="merge-hint">
                        {{ detachHint }}
                    </p>
                    <div class="merge-actions">
                        <TButton variant="outline" @click="detachOpen = false">取消</TButton>
                        <TButton theme="primary" :disabled="!detachName.trim() || detachSameName" :loading="detaching" @click="doDetach">{{ detachAction }}</TButton>
                    </div>
                </div>
            </TDialog>
        </ClientOnly>

        <!-- 合并演员：把另一条档案并进当前这位（同一人的不同写法） -->
        <ClientOnly>
            <TDialog v-model:visible="mergeOpen" header="合并演员" width="520" :footer="false">
                <div class="merge-body">
                    <p class="merge-lead">
                        把另一位演员并进「<b>{{ detail?.name }}</b>」：对方的名字与别名会并入，资料只补空缺，作品按别名自动归到一起。
                    </p>
                    <TInput v-model="mergeKeyword" placeholder="输入要合并的演员名字" clearable />
                    <ul v-if="mergeCandidates.length" class="merge-list">
                        <li v-for="item in mergeCandidates" :key="item.id">
                            <button type="button" :class="{ 'is-active': item.id === mergeTargetId }" @click="mergeTargetId = item.id">
                                <span class="merge-name">{{ item.name }}</span>
                                <small>{{ item.count }} 部 · {{ item.aliasCount }} 个别名</small>
                            </button>
                        </li>
                    </ul>
                    <p v-else class="merge-empty">没有匹配的演员，换个关键词试试。</p>
                    <div class="merge-actions">
                        <TButton variant="outline" @click="mergeOpen = false">取消</TButton>
                        <TButton theme="primary" :disabled="!mergeSelected" :loading="merging" @click="doMerge">
                            合并{{ mergeSelected ? `「${mergeSelected.name}」` : '' }}
                        </TButton>
                    </div>
                </div>
            </TDialog>
        </ClientOnly>
    </div>
</template>

<script setup lang="ts">
// components/library 下的组件自动导入名是 LibraryMovieCard，这里显式导入更直观
import type { FetchOptions } from 'nuxt/app'
import { LinkUnlinkIcon, PanoramaHorizontalIcon, PanoramaVerticalIcon, HeartIcon, HeartFilledIcon } from 'tdesign-icons-vue-next'
import MovieCard from '../../components/library/MovieCard.vue'

interface ActorRowLike {
    birthday: string | null
    height: number | null
    cup: string | null
    bust: number | null
    waist: number | null
    hips: number | null
    birthplace: string | null
    hobby: string | null
    debut: string | null
    zodiac: string | null
    feature: string[]
    bio: string | null
    distinct?: boolean
}

interface ActorDetail {
    name: string
    profile: ActorRowLike | null
    aliases: string[]
    avatar: string
    total: number
    favorite: boolean
    actorSource?: string
    works: { uid?: number; id: string; code: string; title: string; releaseDate: string; uncensored: boolean; hasPoster: boolean; hasFanart?: boolean }[]
}

const route = useRoute()
const actorId = computed(() => Number(route.params.id) || 0)
/** 只读展示用的名字（来自接口，编辑改的是表单） */
const name = computed(() => detail.value?.name || '')

const { data, refresh } = await useFetch<ActorDetail>('/api/actor', {
    query: computed(() => ({ id: actorId.value })),
    key: computed(() => `actor-${actorId.value}`)
})
const detail = computed(() => (data.value?.name ? data.value : null))
/** 当前补全源的展示名；在设置 → 多源抓取里切换 */
const actorSourceLabel = computed(() => {
    const source = detail.value?.actorSource || 'JAVRATE'
    return source === 'JAVRATE' ? 'JavRate' : source
})

const favorite = ref(Boolean(detail.value?.favorite))
watch(() => detail.value?.favorite, (val) => { favorite.value = Boolean(val) })
const toggleFavorite = async (): Promise<void> => {
    const next = !favorite.value
    favorite.value = next
    try {
        await $fetch('/api/actor/favorite', {method: 'POST', body: {id: actorId.value, favorite: next}} as FetchOptions)
        if (data.value) data.value.favorite = next
    } catch {
        favorite.value = !next
    }
}

const form = reactive({
    aliases: [] as string[],
    birthday: '',
    zodiac: '',
    feature: [] as string[],
    bio: '',
    distinct: false,
    height: '',
    cup: '',
    bust: '',
    waist: '',
    hips: '',
    birthplace: '',
    debut: '',
    hobby: ''
})

const avatarPreview = ref('')
const pendingAvatar = ref('')
const avatarUpload = ref<{ triggerUpload: () => void } | null>(null)
const saving = ref(false)
const editing = ref(false)

/** 资料变化时回填表单（首屏 SSR 也会走到） */
watch(
    detail,
    (value) => {
        if (!value) return
        avatarPreview.value = value.avatar || ''
        pendingAvatar.value = ''
        form.aliases = [...(value.aliases || [])]
        const profile = value.profile
        form.birthday = profile?.birthday || ''
        form.height = profile?.height ? String(profile.height) : ''
        form.cup = profile?.cup || ''
        form.bust = profile?.bust ? String(profile.bust) : ''
        form.waist = profile?.waist ? String(profile.waist) : ''
        form.hips = profile?.hips ? String(profile.hips) : ''
        form.birthplace = profile?.birthplace || ''
        form.debut = profile?.debut || ''
        form.hobby = profile?.hobby || ''
        form.zodiac = profile?.zodiac || ''
        form.feature = [...(profile?.feature || [])]
        form.bio = profile?.bio || ''
        form.distinct = Boolean(profile?.distinct)
    },
    { immediate: true }
)

/* ---------- 只读展示 ---------- */
const viewRows = computed(() => {
    const profile = form
    const rows: { label: string; value?: string; chips?: string[] }[] = []
    if (profile.birthday) rows.push({ label: '生日', value: profile.birthday })
    if (profile.zodiac) rows.push({ label: '星座', value: profile.zodiac })
    if (profile.height) rows.push({ label: '身高', value: `${profile.height}cm` })
    if (profile.cup) rows.push({ label: '罩杯', value: profile.cup })
    if (profile.bust) rows.push({ label: '胸围', value: `${profile.bust}cm` })
    if (profile.waist) rows.push({ label: '腰围', value: `${profile.waist}cm` })
    if (profile.hips) rows.push({ label: '臀围', value: `${profile.hips}cm` })
    if (profile.birthplace) rows.push({ label: '出生地', value: profile.birthplace })
    if (profile.debut) rows.push({ label: '出道', value: profile.debut })
    if (profile.hobby) rows.push({ label: '爱好', value: profile.hobby })
    // 多值字段做成 chip 标签，比顿号长串易读
    if (profile.feature.length) rows.push({ label: '特征', chips: profile.feature })
    if (form.aliases.length) rows.push({ label: '别名', chips: form.aliases })
    return rows
})

/** 简介：单独一段展示，太长放不进表格 */
const bioText = computed(() => form.bio.trim())

const startEdit = (): void => {
    editing.value = true
}

const cancelEdit = (): void => {
    // 丢弃未保存的改动，回到接口数据
    const value = detail.value
    if (value) {
        form.aliases = [...(value.aliases || [])]
        const profile = value.profile
        form.birthday = profile?.birthday || ''
        form.height = profile?.height ? String(profile.height) : ''
        form.cup = profile?.cup || ''
        form.bust = profile?.bust ? String(profile.bust) : ''
        form.waist = profile?.waist ? String(profile.waist) : ''
        form.hips = profile?.hips ? String(profile.hips) : ''
        form.birthplace = profile?.birthplace || ''
        form.debut = profile?.debut || ''
        form.hobby = profile?.hobby || ''
        form.zodiac = profile?.zodiac || ''
        form.feature = [...(profile?.feature || [])]
        form.bio = profile?.bio || ''
        avatarPreview.value = value.avatar || ''
        pendingAvatar.value = ''
    }
    editing.value = false
}

/*
 * 作品卡的展示方式：
 * 默认跟随「全部影片」里的竖版/横版偏好（同一个 localStorage 键），
 * 在这里切换也写回同一个键 —— 全站只记一个偏好，不用两处分别设置。
 */
const VIEW_MODE_KEY = 'vt-actor-works-view'
/** 默认横版：作品条用 16:9 更好认；用户切过就按他的选择 */
const worksLayout = ref<'poster' | 'fanart'>('fanart')
onMounted(() => {
    // 读 localStorage 放在 mounted：SSR 读不到，首屏先按默认渲染，水合后再切
    const saved = localStorage.getItem(VIEW_MODE_KEY)
    if (saved === 'poster' || saved === 'fanart') worksLayout.value = saved
})
const setWorksLayout = (value: 'poster' | 'fanart'): void => {
    worksLayout.value = value
    try {
        localStorage.setItem(VIEW_MODE_KEY, value)
    } catch {
        // 隐私模式下写不了，忽略
    }
}

const page = ref(1)
const pageSize = 15
const pagedWorks = computed(() => {
    const list = detail.value?.works || []
    const start = (page.value - 1) * pageSize
    return list.slice(start, start + pageSize)
})

/** 作品卡左上角的发行年份徽章 */
const workYear = (work: { releaseDate?: string }): string => (work.releaseDate || '').slice(0, 4)

/** 作品转成 MovieCard 需要的形状（统一走列表缩略图） */
const cardOf = (work: { uid?: number; id: string; code: string; title: string; uncensored: boolean; hasPoster: boolean; hasFanart?: boolean }) =>
    ({
        id: String(work.uid ?? work.id),
        uid: work.uid,
        code: work.code,
        title: work.title,
        uncensored: work.uncensored,
        hasPoster: work.hasPoster,
        hasFanart: Boolean(work.hasFanart),
        posterSrc: work.hasPoster ? posterUrl(work) : '',
        // 横版模式优先用背景图；缺背景图时 MovieCard 会退回封面
        fanartSrc: work.hasFanart ? `/api/image/movie?name=fanart&key=${encodeURIComponent(String(work.uid ?? work.id))}&thumb=1&w=520` : ''
    }) as unknown as MovieListItem

const goWork = (item: MovieListItem): void => {
    void navigateTo(`/movie/${item.uid || item.id}`)
}

const posterUrl = (work: { uid?: number; id: string; uncensored: boolean }): string =>
    `/api/image/movie?name=poster&key=${encodeURIComponent(String(work.uid ?? work.id))}&thumb=1&w=240`

const pickAvatar = (): void => avatarUpload.value?.triggerUpload()

const onAvatarSelect = (files: File[]): void => {
    const file = files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
        pendingAvatar.value = String(reader.result || '')
        avatarPreview.value = pendingAvatar.value
    }
    reader.readAsDataURL(file)
}

const removeAvatar = async (): Promise<void> => {
    const res = await httpPost('/api/actor', { id: actorId.value, removeAvatar: true })
    if (res.error) {
        MessagePlugin.error(res.msg || '移除失败')
        return
    }
    pendingAvatar.value = ''
    avatarPreview.value = ''
    await refresh()
}

const save = async (): Promise<void> => {
    saving.value = true
    try {
        const res = await httpPost('/api/actor', {
            id: actorId.value,
            aliases: form.aliases,
            birthday: form.birthday,
            height: form.height,
            cup: form.cup,
            bust: form.bust,
            waist: form.waist,
            hips: form.hips,
            birthplace: form.birthplace,
            debut: form.debut,
            hobby: form.hobby,
            zodiac: form.zodiac,
            feature: form.feature,
            bio: form.bio,
            distinct: form.distinct,
            ...(pendingAvatar.value ? { avatar: pendingAvatar.value } : {})
        })
        if (res.error) {
            MessagePlugin.error(res.msg || '保存失败')
            return
        }
        pendingAvatar.value = ''
        editing.value = false
        MessagePlugin.success('已保存')
        await refresh()
    } finally {
        saving.value = false
    }
}

/* ---------- 从 JavRate 补全：异步任务 + 轮询进度 ---------- */
interface EnrichRunState {
    running: boolean
    waiting?: boolean
    preview?: EnrichPreviewLike | null
    actorId: number
    name: string
    stage: string
    progress: number
    error: string | null
    result: {
        actorId: number
        name: string
        renamed: boolean
        previousName: string
        fields: string[]
        aliasCount: number
        skippedAliases: { alias: string; owner: string }[]
        hasAvatar: boolean
    } | null
}

const enrichState = ref<EnrichRunState | null>(null)
const enriching = computed(() => Boolean(enrichState.value?.running))
const enrichProgress = computed(() => enrichState.value?.progress ?? 0)
const enrichStage = computed(() => enrichState.value?.stage || '准备中')

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/* ---------- 补全确认弹层 ---------- */
interface EnrichPreviewLike {
    name: string
    aliases: string[]
    birthday: string | null
    zodiac: string | null
    height: number | null
    cup: string | null
    bust: number | null
    waist: number | null
    hips: number | null
    birthplace?: string | null
    hobby?: string | null
    feature: string[]
    bio: string | null
    hasAvatar: boolean
    sourceUrl: string
    matchedBy: string
    hits: number
    renamed: boolean
    warnings: string[]
}

const previewOpen = ref(false)
const preview = ref<EnrichPreviewLike | null>(null)
const previewAvatar = ref('')
const previewIncludeAvatar = ref(true)
const previewApplying = ref(false)
const previewWarnings = computed(() => preview.value?.warnings || [])

const openPreview = (value: EnrichPreviewLike): void => {
    preview.value = value
    previewIncludeAvatar.value = value.hasAvatar
    previewAvatar.value = value.hasAvatar ? `/api/actor/enrich/avatar?t=${Date.now()}` : ''
    previewOpen.value = true
}

const resolvePreview = async (apply: boolean): Promise<void> => {
    if (previewApplying.value) return
    previewApplying.value = true
    try {
        const res = await httpPost<{ applied?: boolean; state?: { result?: EnrichRunState['result'] } }>('/api/actor/enrich/apply', {
            apply,
            includeAvatar: previewIncludeAvatar.value
        })
        if (res.error) {
            MessagePlugin.error(res.msg || '应用失败')
            return
        }
        previewOpen.value = false
        preview.value = null
        if (!apply) {
            MessagePlugin.success('已放弃这次抓到的资料')
            return
        }
        await afterEnrich(res.state?.result ?? null)
    } finally {
        previewApplying.value = false
    }
}

// 刷新页面后接上服务端状态：运行中就继续轮询，等确认就直接弹窗，别让结果悬着
onMounted(async () => {
    const state = await $fetch<EnrichRunState>('/api/actor/enrich').catch((): null => null)
    if (!state || (!state.running && !state.waiting)) return
    enrichState.value = state
    if (state.waiting && state.preview) {
        openPreview(state.preview)
        return
    }
    if (state.running) void pollEnrich()
})

/* ---------- 移出关联：扫描按名字连错人时，把这部片拆到新档案 ---------- */
type WorkRow = { uid?: number; id: string; code: string; title: string; uncensored: boolean; hasPoster: boolean; hasFanart?: boolean }

const detachOpen = ref(false)
const detaching = ref(false)
const detachItem = ref<WorkRow | null>(null)
const detachName = ref('')

const detachNameExists = computed(() => {
    const name = detachName.value.trim()
    if (!name) return false
    return mergeList.value.some((item) => item.name === name && item.id !== actorId.value)
})
/** 名字没换：按名字同步时会归回原演员，直接拦住 */
const detachSameName = computed(() => {
    const name = detachName.value.trim()
    if (!name || !detail.value?.name) return false
    return name === detail.value.name
})
const detachAction = computed(() => (detachNameExists.value ? '改挂给这位演员' : '移出并新建'))
const detachHint = computed(() => {
    if (!detachName.value.trim()) return '填一个新名字，比如加个后缀区分；名字不变会被下次同步归回原演员。'
    if (detachSameName.value) return '和当前名字一样，不能这样拆——换一个写法，例如加后缀「（2）」。'
    if (detachNameExists.value) return '这个名字已有档案，会把这部的关联改挂过去。'
    return '会新建一条档案，之后可以单独补全资料。'
})

const openDetach = async (work: WorkRow): Promise<void> => {
    detachItem.value = work
    detachName.value = ''
    detachOpen.value = true
    if (!mergeList.value.length) {
        try {
            const res = await $fetch<{ list: MergeCandidate[] }>('/api/actors')
            mergeList.value = res.list || []
        } catch {
            // 名字候选拉不到不影响主流程，按「新建」处理
        }
    }
}

const doDetach = async (): Promise<void> => {
    const work = detachItem.value
    if (!work || detaching.value) return
    detaching.value = true
    try {
        const res = await httpPost<{ actorId?: number; name?: string; reused?: boolean }>('/api/actor/detach', {
            itemId: work.id,
            actorId: actorId.value,
            name: detachName.value.trim()
        })
        if (res.error) {
            MessagePlugin.error(res.msg || '移出失败')
            return
        }
        detachOpen.value = false
        MessagePlugin.success(res.reused ? `已改挂到「${res.name}」` : `已移出到新档案「${res.name}」`)
        mergeList.value = []
        await refresh()
    } finally {
        detaching.value = false
    }
}

/* ---------- 合并演员：补全时被跳过的别名，人工在这里合并 ---------- */
interface MergeCandidate {
    id: number
    name: string
    count: number
    aliasCount: number
}

const mergeOpen = ref(false)
const mergeKeyword = ref('')
const mergeTargetId = ref(0)
const merging = ref(false)
const mergeList = ref<MergeCandidate[]>([])

const mergeCandidates = computed(() => {
    const keyword = mergeKeyword.value.trim().toLowerCase()
    const pool = mergeList.value.filter((item) => item.id && item.id !== actorId.value)
    const hit = keyword ? pool.filter((item) => item.name.toLowerCase().includes(keyword)) : pool
    return hit.slice(0, 12)
})
const mergeSelected = computed(() => mergeList.value.find((item) => item.id === mergeTargetId.value) || null)

const openMerge = async (): Promise<void> => {
    mergeOpen.value = true
    mergeKeyword.value = ''
    mergeTargetId.value = 0
    if (mergeList.value.length) return
    // 列表只在第一次打开时拉：演员总数上千，没必要每次进页面都取
    try {
        const res = await $fetch<{ list: MergeCandidate[] }>('/api/actors')
        mergeList.value = res.list || []
    } catch {
        MessagePlugin.error('读取演员列表失败')
    }
}

const doMerge = async (): Promise<void> => {
    const target = mergeSelected.value
    if (!target || merging.value) return
    merging.value = true
    try {
        const res = await httpPost<{ mergedCount?: number }>('/api/actor/merge', { targetId: actorId.value, sourceIds: [target.id] })
        if (res.error) {
            MessagePlugin.error(res.msg || '合并失败')
            return
        }
        mergeOpen.value = false
        MessagePlugin.success(`已把「${target.name}」合并进来`)
        mergeList.value = []
        await refresh()
    } finally {
        merging.value = false
    }
}

/** 轮询进度，结束后刷新页面数据 */
const enrich = async (): Promise<void> => {
    if (enriching.value) return
    const res = await httpPost<{ started?: boolean; state?: EnrichRunState }>('/api/actor/enrich', { id: actorId.value })
    if (res.error) {
        MessagePlugin.error(res.msg || '没能启动补全')
        return
    }
    enrichState.value = res.state || null
    await pollEnrich()
}

/** 轮询到补全结束（或在等待确认时停下） */
const pollEnrich = async (): Promise<void> => {
    // 抓取一般几秒，最多等 60 秒；服务端单任务，不用考虑并发
    for (let tick = 0; tick < 85; tick += 1) {
        if (!enrichState.value?.running) break
        await wait(700)
        // 单次失败不算结束，下一轮接着查
        const state = await $fetch<EnrichRunState>('/api/actor/enrich').catch((): null => null)
        if (state) enrichState.value = state
        if (!state?.running) break
    }

    const final = enrichState.value
    if (final?.error) {
        MessagePlugin.error(final.error)
        return
    }
    // 有歧义：服务端停在「等待确认」，这里弹窗让用户看一眼
    if (final?.waiting && final.preview) {
        openPreview(final.preview)
        return
    }
    await afterEnrich(final?.result ?? null)
}

/** 补全（或确认应用）之后：提示 + 刷新 / 跳转 */
const afterEnrich = async (result: EnrichRunState['result']): Promise<void> => {
    if (!result) {
        MessagePlugin.error('补全结束但没有拿到资料，稍后再试')
        return
    }
    // 提示：主名变了先说主名，再说补了哪些字段
    const message = result.renamed
        ? `主名已更新为「${result.name}」，${result.fields.length ? `补全 ${result.fields.join('、')}` : '没有新增字段'}`
        : result.fields.length
          ? `已补全 ${result.fields.join('、')}`
          : '资料没有变化'
    MessagePlugin.success(message)
    if (result.skippedAliases.length) {
        const owners = [...new Set(result.skippedAliases.map((item) => item.owner))].join('、')
        MessagePlugin.warning(`${result.skippedAliases.length} 个别名属于「${owners}」，已跳过；可在「合并演员」里把两条并起来`)
    }

    // 改名或合并后这条档案可能换了 id，跟着跳过去
    if (result.actorId && result.actorId !== actorId.value) {
        await navigateTo(`/actor/${result.actorId}`)
        return
    }
    editing.value = false
    await refresh()
}

useHead({ title: computed(() => `${name.value} · 演员`) })
</script>

<style scoped>
.actor-page {
    gap: 16px;
}

.back-link {
    align-self: flex-start;
    color: var(--app-muted);
    font-size: 12px;
}

.back-link:hover {
    color: var(--app-gold);
}

.actor-top {
    display: grid;
    /* 左窄右宽：资料 / 简介是内容主体；编辑态表单也落在右列 */
    grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
    gap: 16px;
    /* 两栏等高：左栏面板随右栏拉伸，不再出现底部大空白 */
    align-items: stretch;
}

.actor-hero {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px;
}

.hero-face {
    position: relative;
    width: 100%;
    aspect-ratio: 3 / 4;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-lg);
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-family: var(--font-display);
    font-size: 46px;
    cursor: pointer;
    display: grid;
    place-items: center;
}

.hero-face img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.face-hint {
    position: absolute;
    inset: auto 0 0;
    padding: 5px;
    background: rgb(0 0 0 / 55%);
    color: #fff;
    font-size: 11px;
    font-style: normal;
    opacity: 0;
    text-align: center;
    transition: opacity 0.16s ease;
}

.hero-face:hover .face-hint {
    opacity: 1;
}

.hero-fav {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 8px 12px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md, 10px);
    background: var(--app-surface-soft);
    color: var(--app-ink);
    font-size: 13px;
    cursor: pointer;
}

.hero-fav.is-fav {
    border-color: var(--app-gold-line);
    color: var(--app-gold);
}

/* TUpload 只做文件选择，本身不可见；triggerUpload() 触发内部 input.click()，不能用 display:none */
.avatar-input {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
}

.hero-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.merge-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.merge-lead {
    margin: 0;
    color: var(--app-muted);
    font-size: 12px;
    line-height: 1.7;
}

.merge-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 260px;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
}

.merge-list button {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-soft);
    color: var(--app-ink);
    font-size: 13px;
    text-align: left;
    cursor: pointer;
}

.merge-list button:hover {
    border-color: var(--app-gold-line);
}

.merge-list button.is-active {
    border-color: var(--app-gold);
    background: var(--app-gold-wash);
}

.merge-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.merge-list small {
    flex: none;
    color: var(--app-faint);
    font-size: 11px;
}

.merge-empty {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
}

.merge-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
}

.hero-progress {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 10px;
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
    max-width: 260px;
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
    transition: width 200ms ease;
}

.hero-progress em {
    font-family: var(--font-mono);
    font-style: normal;
}

.hero-name {
    margin: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 26px;
    font-weight: 600;
    letter-spacing: -0.02em;
    user-select: text;
}

.hero-meta {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
}

.fact-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.fact {
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-muted);
    font-size: 11px;
}

/* 右卡 header 的操作按钮：编辑 / 补全 / 合并都集中在这里 */
.head-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
}

.actor-view,
.actor-form,
.actor-works {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 18px;
}

.view-grid {
    display: flex;
    flex-direction: column;
    margin: 0;
    font-size: 13px;
}

/* 行式资料表：每行一条虚线分隔，label 定宽、值撑满 */
.view-row {
    display: grid;
    grid-template-columns: 76px minmax(0, 1fr);
    gap: 12px;
    padding: 8px 0;
    border-bottom: 1px dashed var(--app-line);
}

.view-row:last-child {
    border-bottom: 0;
}

.view-row dt {
    color: var(--app-faint);
    padding-top: 1px;
}

.view-row dd {
    margin: 0;
    color: var(--app-ink);
    line-height: 1.6;
    user-select: text;
}

/* 特征 / 别名：chip 标签，多值自动换行 */
.chip-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.chip {
    padding: 2px 10px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-ink-soft);
    font-size: 12px;
    line-height: 1.5;
}

.bio-block {
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid var(--app-line);
}

.bio-label {
    display: block;
    margin-bottom: 6px;
    color: var(--app-faint);
    font-size: 12px;
}

.bio-text {
    margin: 0;
    color: var(--app-ink-soft);
    font-size: 13px;
    line-height: 1.75;
    user-select: text;
}

.view-empty {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
}

.form-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 2px;
}

.field {
    display: flex;
    flex-direction: column;
    gap: 5px;
}

.field > span {
    color: var(--app-muted);
    font-size: 11px;
}

.field em {
    margin-left: 6px;
    color: var(--app-faint);
    font-style: normal;
}

.field-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
}

.related-grid {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 14px;
}

.related-grid.is-fanart {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 16px;
}

/* ---------- 补全确认弹层 ---------- */
.preview-warn {
    padding: 10px 12px;
    border: 1px solid rgb(214 168 90 / 40%);
    border-radius: var(--app-radius-md);
    background: rgb(214 168 90 / 10%);
}

.preview-warn p {
    margin: 0;
    color: var(--app-ink-soft);
    font-size: 12px;
    line-height: 1.7;
}

.preview-warn p + p {
    margin-top: 4px;
}

.preview-top {
    display: flex;
    align-items: center;
    gap: 12px;
}

.preview-avatar {
    display: grid;
    flex: none;
    width: 64px;
    height: 64px;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-soft);
    color: var(--app-faint);
    font-size: 11px;
    place-items: center;
}

.preview-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.preview-name {
    margin: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 15px;
    font-weight: 600;
}

.preview-sub {
    margin: 3px 0 0;
    color: var(--app-faint);
    font-size: 12px;
}

.preview-aliases {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
}

.preview-aliases-label {
    color: var(--app-faint);
    font-size: 12px;
}

.preview-alias {
    padding: 2px 8px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    background: var(--app-surface-soft);
    color: var(--app-ink-soft);
    font-size: 11.5px;
}

.preview-grid {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr);
    gap: 6px 10px;
    margin: 0;
    font-size: 12px;
}

.preview-grid dt {
    color: var(--app-faint);
}

.preview-grid dd {
    margin: 0;
    color: var(--app-ink);
}

.preview-bio {
    max-height: 96px;
    margin: 0;
    overflow: auto;
    color: var(--app-muted);
    font-size: 12px;
    line-height: 1.75;
}

.preview-check {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--app-muted);
    font-size: 12px;
}

/* ---------- 头部「独立档案」标记 ---------- */
.hero-tag {
    margin-left: 8px;
    padding: 1px 7px;
    border: 1px solid var(--app-gold-line);
    border-radius: 999px;
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
    font-size: 11px;
}

/* 开关类字段：标题在左，控件在右 */
.field.is-inline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.work-cell {
    position: relative;
}

/* 左上角：发行年份徽章，常显（z-index 提层，避免被卡片图盖住） */
.work-year {
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 2;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgb(10 15 18 / 78%);
    color: rgb(255 255 255 / 86%);
    font-size: 11px;
    letter-spacing: 0.4px;
    backdrop-filter: blur(6px);
}

/* 右上角：悬停 / 触屏都能看到，把这条关联拆出来的入口 */
.work-detach {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border: 1px solid rgb(255 255 255 / 22%);
    border-radius: 999px;
    background: rgb(10 15 18 / 78%);
    color: rgb(255 255 255 / 86%);
    font-size: 11px;
    cursor: pointer;
    opacity: 0;
    backdrop-filter: blur(6px);
    transition: opacity 140ms ease, border-color 140ms ease, color 140ms ease;
}

.work-cell:hover .work-detach,
.work-detach:focus-visible {
    opacity: 1;
}

.work-detach:hover {
    /* 这枚按钮压在图片上、底是固定的深色，不能用主题金色 token：
       亮色主题里 --app-gold-soft 是浅奶油，暗色主题里却是深棕，hover 后直接看不见 */
    border-color: #d7a24d;
    background: rgb(10 15 18 / 88%);
    color: #fff;
}

.work-detach svg {
    font-size: 13px;
}

@media (hover: none) {
    /* 触屏没有悬停，默认就显示，否则这个入口不可达 */
    .work-detach {
        opacity: 1;
    }
}

.merge-hint {
    margin: 0;
    color: var(--app-faint);
    font-size: 12px;
    line-height: 1.6;
}

.works-head {
    align-items: center;
}

.view-switch {
    display: inline-flex;
    flex: none;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--app-line);
    border-radius: 9px;
    background: var(--app-surface-soft);
}

.view-switch button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 9px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--app-muted);
    font-size: 12px;
    cursor: pointer;
    transition: background 140ms ease, color 140ms ease, box-shadow 140ms ease;
}

.view-switch button:hover {
    color: var(--app-ink);
}

.view-switch button.is-active {
    background: var(--app-surface-raised);
    color: var(--app-ink);
    box-shadow: 0 1px 2px rgb(20 26 29 / 10%);
}

.view-switch svg {
    font-size: 15px;
}

/* 作品网格按屏宽降列，手机上不至于挤成一条 */
@media (max-width: 1280px) {
    .related-grid {
        grid-template-columns: repeat(6, minmax(0, 1fr));
    }

    .related-grid.is-fanart {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
}

@media (max-width: 1024px) {
    .related-grid {
        grid-template-columns: repeat(5, minmax(0, 1fr));
    }

    .related-grid.is-fanart {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    /* 窄屏只留图标，把标题那一行让给「N 部」 */
    .view-switch .view-label {
        display: none;
    }
}

.works-pager {
    display: flex;
    justify-content: center;
    margin-top: 14px;
}

.work-card {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: inherit;
    text-decoration: none;
}

.work-thumb {
    display: grid;
    aspect-ratio: 3 / 4;
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: 8px;
    background: var(--app-surface-soft);
    color: var(--app-faint);
    font-size: 12px;
    place-items: center;
}

.work-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.work-card b {
    overflow: hidden;
    color: var(--app-ink);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.work-card small {
    color: var(--app-faint);
    font-size: 10px;
}



.empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 60px 20px;
    border: 1px dashed var(--app-line);
    border-radius: var(--app-radius-lg);
    color: var(--app-muted);
    text-align: center;
}

.block-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
}

.block-title {
    margin: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 15px;
}

.block-sub {
    margin: 0;
    color: var(--app-faint);
    font-size: 11px;
}

@media (max-width: 900px) {
    .actor-top {
        grid-template-columns: minmax(0, 1fr);
    }

    .related-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}

@media (max-width: 768px) {
    .actor-page {
        padding: 0;
    }

    .related-grid,
    .related-grid.is-fanart {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
    }

    .actor-hero {
        flex-direction: column;
        align-items: center;
        text-align: center;
    }
    .actor-hero,
    .actor-view,
    .actor-works {
        border-radius: 0;
    }

    .hero-face {
        flex: none;
        width: 140px;
    }

    .hero-copy {
        align-items: center;
    }

    .field-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .work-grid {
        grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
        gap: 8px;
    }
}
</style>
