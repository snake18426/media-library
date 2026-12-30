<template>
    <div class="app-shell">
        <header class="app-nav">
            <div class="nav-inner">
                <div class="nav-left">
                    <!-- 手机端：非首页把 logo 让给返回箭头，省一行高度也顺手 -->
                    <TButton v-if="route.path !== '/'" variant="text" class="nav-back" title="返回" aria-label="返回" @click="goBack">
                        <template #icon>
                            <ChevronLeftIcon size="26" />
                        </template>
                    </TButton>
                    <NuxtLink to="/" class="brand" title="返回首页">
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
                        <span class="brand-copy">
                            {{ siteName }}
                        </span>
                    </NuxtLink>
                </div>
                <!-- 搜索框：桌面与手机都常驻，不再点图标展开 -->
                <div class="nav-search-wrap">
                    <GlobalSearch />
                </div>

                <div class="nav-tail">
                    <!-- 媒体库面板用 TPopup：定位、悬停开关、点外部收起都由 TD 负责 -->
                    <TPopup
                        :visible="libMenuOpen"
                        trigger="hover"
                        placement="bottom-right"
                        :show-arrow="false"
                        :delay="[60, 140]"
                        @visible-change="(visible: boolean) => (libMenuOpen = visible)"
                    >
                        <NuxtLink to="/library" class="nav-link" :class="{ 'is-active': libraryActive }" :title="libraryLabel">
                            <MovieClapperIcon class="nav-icon" />
                            <span class="nav-label">{{ libraryLabel }}</span>
                            <ChevronDownIcon class="nav-caret" :class="{ 'is-open': libMenuOpen }" />
                        </NuxtLink>

                        <template #content>
                            <div class="nav-panel lib-panel" @click="closeMenus">
                                <div class="panel-head">
                                    <span>媒体库</span>
                                    <NuxtLink to="/library/all" class="panel-link" :class="{ 'is-active': route.path === '/library/all' }">全部影片 · {{ totalItems }} 部</NuxtLink>
                                </div>

                                <div class="lib-grid">
                                    <NuxtLink v-for="library in libraries" :key="library.id" :to="`/library/${library.id}`" class="lib-cell"
                                              :class="{ 'is-active': route.path === `/library/${library.id}` }"
                                    >
                                        <span class="lib-thumb">
                                            <img v-if="coverOf(library)" :src="coverOf(library)" :alt="library.name" loading="lazy" @error="hideCover(library.id)" />
                                            <span v-else class="lib-thumb-fallback">{{ library.name.slice(0, 1) }}</span>
                                        </span>
                                        <span class="lib-meta">
                                            <b>{{ library.name }}</b>
                                            <small>{{ library.itemCount || 0 }} 部</small>
                                        </span>
                                    </NuxtLink>
                                </div>

                                <div class="panel-foot">
                                    <NuxtLink to="/settings" class="foot-link" @click="closeMenus">管理媒体库</NuxtLink>
                                </div>
                            </div>
                        </template>
                    </TPopup>

                    <NuxtLink to="/actors" class="nav-link" :class="{ 'is-active': route.path === '/actors' }" title="演员">
                        <UserIcon class="nav-icon" />
                        <span class="nav-label">演员</span>
                    </NuxtLink>

                    <NuxtLink to="/tags" class="nav-link" :class="{ 'is-active': route.path === '/tags' }" title="标签">
                        <BookmarkIcon class="nav-icon" />
                        <span class="nav-label">标签</span>
                    </NuxtLink>

                    <!-- 有任务在跑时给一个明确状态，空闲时整块不出现 -->
                    <span v-if="isBusy" class="work-chip"><i />{{ workLabel }}</span>

                    <!-- 控制台：悬停展开分区菜单，点标题仍直接进概览 -->
                    <TPopup
                        :visible="consoleMenuOpen"
                        trigger="hover"
                        placement="bottom-right"
                        :show-arrow="false"
                        :delay="[60, 140]"
                        @visible-change="(visible: boolean) => (consoleMenuOpen = visible)"
                    >
                        <NuxtLink to="/system" class="nav-link task-link" :class="{ 'is-active': consoleMode }" title="控制台">
                            <DashboardIcon class="nav-icon" />
                            <span class="nav-label">控制台</span>
                            <ChevronDownIcon class="nav-caret" :class="{ 'is-open': consoleMenuOpen }" />
                            <i v-if="busyTaskCount" class="task-badge">{{ busyTaskCount }}</i>
                        </NuxtLink>

                        <template #content>
                            <div class="nav-panel console-panel" @click="closeMenus">
                                <NuxtLink
                                    v-for="item in consoleLinks"
                                    :key="item.to"
                                    :to="item.to"
                                    class="console-cell"
                                    :class="{ 'is-active': isConsoleSectionActive(route.path, item) }"
                                    @click="closeMenus"
                                >
                                    <component :is="item.icon" class="console-icon" />
                                    <span class="console-copy">
                                            <b>{{ item.label }}</b>
                                            <small>{{ item.hint }}</small>
                                        </span>
                                </NuxtLink>
                            </div>
                        </template>
                    </TPopup>

                    <!-- 深浅色切换：放在顶栏随手可点，不再藏进个人中心 -->
                    <button type="button" class="theme-toggle" :title="isDark ? '切换到亮色' : '切换到暗色'" @click="toggleTheme">
                        <MoonIcon v-if="!isDark" />
                        <SunnyIcon v-else />
                    </button>

                    <!-- 账户：TPopup 自绘面板，和媒体库 / 控制台面板共用同一套玻璃与选中样式 -->
                    <TPopup
                        :visible="userMenuOpen"
                        trigger="click"
                        placement="bottom-right"
                        :show-arrow="false"
                        @visible-change="(visible: boolean) => (userMenuOpen = visible)"
                    >
                        <button type="button" class="avatar-button" title="账户" aria-label="账户">
                            <!-- TAvatar 带图片时 SSR 是 span、客户端是 div，包一层 ClientOnly 免得 hydration 报错 -->
                            <ClientOnly>
                                <TAvatar :image="profile.avatar || undefined" size="30px">{{ initials }}</TAvatar>
                                <template #fallback><span class="avatar-initials">{{ initials }}</span></template>
                            </ClientOnly>
                            <ChevronDownIcon class="nav-caret" />
                        </button>

                        <template #content>
                            <div class="mini-popup user-popup" @click="userMenuOpen = false">
                                <div class="mini-popup-head">
                                    <ClientOnly>
                                        <TAvatar :image="profile.avatar || undefined" size="36px">{{ initials }}</TAvatar>
                                        <template #fallback><span class="avatar-initials is-lg">{{ initials }}</span></template>
                                    </ClientOnly>
                                    <span class="mini-popup-copy">
                                        <b>{{ displayName }}</b>
                                        <small>{{ profile.username || 'admin' }}</small>
                                    </span>
                                </div>
                                <NuxtLink to="/favorites" class="popup-item" :class="{ 'is-active': route.path === '/favorites' }">
                                    <HeartIcon class="popup-icon" />
                                    <span>我的收藏</span>
                                </NuxtLink>
                                <NuxtLink to="/history" class="popup-item" :class="{ 'is-active': route.path === '/history' }">
                                    <HistoryIcon class="popup-icon" />
                                    <span>观看历史</span>
                                </NuxtLink>
                                <NuxtLink to="/profile" class="popup-item" :class="{ 'is-active': route.path === '/profile' }">
                                    <UserCircleIcon class="popup-icon" />
                                    <span>个人设置</span>
                                </NuxtLink>
                                <button type="button" class="popup-item is-danger" @click="logout">
                                    <LogoutIcon class="popup-icon" />
                                    <span>退出登录</span>
                                </button>
                            </div>
                        </template>
                    </TPopup>
                </div>

                <!-- 手机端：其余入口全收进「···」下拉（放在 nav-tail 外，避免被其 display:none 隐藏） -->
                <TPopup
                    :visible="mobileMenuOpen"
                    trigger="click"
                    placement="bottom-right"
                    :show-arrow="false"
                    @visible-change="(visible: boolean) => (mobileMenuOpen = visible)"
                >
                    <button
                        type="button"
                        class="mobile-nav-icon"
                        :class="{ 'is-open': mobileMenuOpen }"
                        :aria-expanded="mobileMenuOpen"
                        title="更多"
                        aria-label="更多"
                    >
                        <EllipsisIcon />
                    </button>

                    <template #content>
                        <div class="mini-popup mobile-popup" @click="mobileMenuOpen = false">
                            <span class="mini-popup-label">导航</span>
                            <NuxtLink to="/library" class="popup-item" :class="{ 'is-active': libraryActive }">
                                <MovieClapperIcon class="popup-icon" />
                                <span>{{ libraryLabel }}</span>
                            </NuxtLink>
                            <NuxtLink to="/actors" class="popup-item" :class="{ 'is-active': route.path === '/actors' }">
                                <UserIcon class="popup-icon" />
                                <span>演员</span>
                            </NuxtLink>
                            <NuxtLink to="/tags" class="popup-item" :class="{ 'is-active': route.path === '/tags' }">
                                <BookmarkIcon class="popup-icon" />
                                <span>标签</span>
                            </NuxtLink>
                            <NuxtLink to="/history" class="popup-item" :class="{ 'is-active': route.path === '/history' }">
                                <HistoryIcon class="popup-icon" />
                                <span>历史</span>
                            </NuxtLink>
                            <NuxtLink to="/favorites" class="popup-item" :class="{ 'is-active': route.path === '/favorites' }">
                                <HeartIcon class="popup-icon" />
                                <span>收藏</span>
                            </NuxtLink>
                            <NuxtLink to="/system" class="popup-item" :class="{ 'is-active': consoleMode }">
                                <DashboardIcon class="popup-icon" />
                                <span>控制台</span>
                                <i v-if="busyTaskCount" class="task-badge is-inline">{{ busyTaskCount }}</i>
                            </NuxtLink>

                            <span class="popup-divider" />

                            <span class="mini-popup-label">偏好与账户</span>
                            <button type="button" class="popup-item" @click="toggleTheme">
                                <SunnyIcon v-if="isDark" class="popup-icon" />
                                <MoonIcon v-else class="popup-icon" />
                                <span>{{ isDark ? '切换到亮色' : '切换到暗色' }}</span>
                            </button>
                            <NuxtLink to="/profile" class="popup-item" :class="{ 'is-active': route.path === '/profile' }">
                                <UserCircleIcon class="popup-icon" />
                                <span>个人设置</span>
                            </NuxtLink>
                            <button type="button" class="popup-item is-danger" @click="logout">
                                <LogoutIcon class="popup-icon" />
                                <span>退出登录</span>
                            </button>
                        </div>
                    </template>
                </TPopup>
            </div>
        </header>

        <main class="app-content">
            <!-- 控制台分区切换交给顶栏「控制台」下拉，页面不再挂左侧栏，内容独占整幅 -->
            <div class="content-row" :class="{ 'is-console': consoleMode }">
                <!-- 手机端没有下拉菜单可用，靠这条分区条在控制台内部切换 -->
                <ConsoleTabs v-if="consoleMode" />
                <div class="content-body">
                    <slot />
                </div>
            </div>
        </main>

        <!-- 面板展开时铺一层极淡遮罩，点击空白能收起 -->

    </div>

    <!-- 收藏弹窗挂在全局：卡片、详情页都只是唤起它 -->
    <MovieFavoriteDialog />

    <!-- 全局播放器：影片详情、卡片等任意入口调起，层级高于弹窗 -->
    <VideoPlayer />
</template>

<script setup lang="ts">
import type { ProfileState } from '../composables/useProfile'
import VideoPlayer from '../components/library/VideoPlayer.vue'
import GlobalSearch from '../components/layout/GlobalSearch.vue'
import ConsoleTabs from '../components/layout/ConsoleTabs.vue'
import {
    BookmarkIcon,
    ChevronDownIcon,
    ChevronLeftIcon,
    // 控制台分区定义在 composables/consoleNav.ts，图标由那边统一管理
    DashboardIcon,
    EllipsisIcon,
    HeartIcon,
    HistoryIcon,
    LogoutIcon,
    MoonIcon,
    MovieClapperIcon,
    SunnyIcon,
    UserIcon,
    UserCircleIcon
} from 'tdesign-icons-vue-next'

/** 导航下拉用的库：比 Library 多一张可选作导航图的封面 */
interface NavLibrary extends Library {
    covers: { id: string; uid?: number; uncensored: boolean; hasFanart: boolean; hasPoster: boolean }[]
}

const route = useRoute()
/** 控制台模式：概览 / 任务 / 媒体库 / 播放 / 外观 / 刮削 共用同一套框架 */
const consoleMode = computed(() => isConsolePath(route.path))
const username = ref('')
const workState = useWorkState()
const { resolved: themeResolved, setMode: setTheme } = useTheme()
const isDark = computed(() => themeResolved.value === 'dark')
const toggleTheme = (): void => setTheme(isDark.value ? 'light' : 'dark')

/* ---------- 个人资料：昵称与头像（与「个人设置」页共用一份 state） ---------- */
const profile = useProfileState()
const displayName = computed(() => profile.value.displayName || profile.value.name || username.value || 'admin')
const initials = computed(() => (displayName.value || 'A').trim().slice(0, 1).toUpperCase())

/** 用 useRequestFetch：SSR 时带上会话 cookie，服务端也能拿到昵称与头像 */
const request = useRequestFetch()

const loadProfile = async (): Promise<void> => {
    try {
        const res = (await request<ProfileState>('/api/profile')) || ({} as ProfileState)
        profile.value = { name: res.name || '', displayName: res.displayName || '', username: res.username || '', avatar: res.avatar || '' }
        username.value = res.username || ''
    } catch {
        /* 读不到就保持空 */
    }
}
await loadProfile()

const siteName = useSiteName()
const libraries = ref<NavLibrary[]>([])
const brokenCovers = ref<number[]>([])

/** 库列表 + 封面：扫描结束后条数会变，跟列表修订号一起刷新 */
const loadLibraries = async (): Promise<void> => {
    try {
        const res = await $fetch<{ list: NavLibrary[] }>('/api/libraries/overview')
        libraries.value = res.list || []
    } catch {
        /* 未登录 / 接口异常时只留基础导航 */
    }
}
const listRevision = useListRevision()
const scanState = useScanState()
onMounted((): void => {
    void loadLibraries()
})
watch(listRevision, (): void => {
    void loadLibraries()
})

const totalItems = computed(() => libraries.value.reduce<number>((sum, library) => sum + (library.itemCount || 0), 0))

/** 导航图优先用横版背景图，没有就退回竖版封面；两个都没有时显示首字 */
const coverOf = (library: NavLibrary): string => {
    if (brokenCovers.value.includes(library.id)) return ''
    const cover = library.covers?.find((item) => item.hasFanart) || library.covers?.find((item) => item.hasPoster)
    if (!cover) return ''
    const name = cover.hasFanart ? 'fanart' : 'poster'
    const width = cover.hasFanart ? 360 : 160
    return `/api/image/movie?name=${name}&key=${encodeURIComponent(String(cover.uid ?? cover.id))}&thumb=1&w=${width}`
}
const hideCover = (id: number): void => {
    if (!brokenCovers.value.includes(id)) brokenCovers.value.push(id)
}

/* ---------- 手机端顶栏：「···」下拉 ---------- */
/* ---------- 顶栏面板：TPopup 负责定位与开关，这里只保留受控状态 ---------- */
const libMenuOpen = ref(false)
const consoleMenuOpen = ref(false)
const userMenuOpen = ref(false)
const mobileMenuOpen = ref(false)

/** 控制台里的分区，与手机端分区条共用一份定义 */
const consoleLinks = consoleSections

/**
 * 手机端返回：只认「站内上一页」。
 * window.history.length 会把「从新标签直接打开」也算成 >1（浏览器本身有历史），
 * 那种情况点返回会退到站外或没反应，所以读 vue-router 写进 history.state 的 back。
 */
const router = useRouter()
const goBack = (): void => {
    const back = (window.history.state as { back?: string | null } | null)?.back
    if (back) router.back()
    else void navigateTo('/')
}

const closeMenus = (): void => {
    libMenuOpen.value = false
    consoleMenuOpen.value = false
}

const libraryActive = computed(() => route.path === '/library' || route.path.startsWith('/library/'))

/** 进到某个库里时，按钮直接显示库名，比一直写「媒体库」更好定位 */
const libraryLabel = computed(() => {
    if (!route.path.startsWith('/library/')) return '媒体库'
    const id = Number(route.path.split('/')[2])
    return libraries.value.find((library) => library.id === id)?.name || '媒体库'
})

// 换页即收起，避免面板悬在下一个页面上
watch(
    () => route.fullPath,
    () => closeMenus()
)

/**
 * 顶栏任务按钮的角标：排队 + 执行中的任务数。
 * 只在首屏挂载与 SSE 事件（扫描 / 刮削开始结束、任务失败）后刷新，不做固定轮询，
 * 避免播放等页面上周期性请求 /api/task/list；断线重连握手时会再对账一次。
 */
const busyTaskCount = ref(0)
const refreshTaskCount = async (): Promise<void> => {
    try {
        const res = await $fetch<{ list: { status: string }[] }>('/api/task/list')
        busyTaskCount.value = (res.list || []).filter((task) => ['queued', 'running'].includes(task.status)).length
    } catch {
        // 未登录 / 接口异常时不显示角标
    }
}
watch([listRevision, scanState], (): void => {
    void refreshTaskCount()
})
onMounted(() => {
    void refreshTaskCount()
})

const workLabels: Record<string, string> = {
    '': '空闲',
    scanning: '扫描中',
    'scan-complete': '扫描完成',
    scraping: '刮削中',
    'updating-actors': '更新演员资料',
    'scrape-complete': '刮削完成',
    'optimizing-metadata': '优化元数据'
}
const workLabel = computed(() => workLabels[workState.value] || '处理中')
const isBusy = computed(() => ['scanning', 'scraping', 'updating-actors', 'optimizing-metadata'].includes(workState.value))

/** 顶栏账户下拉：只有两项，和手机端下拉的写法保持一致 */
const logout = async () => {
    closeMenus()
    await $fetch('/api/auth/logout', { method: 'POST' })
    await navigateTo('/login', { replace: true })
}

</script>

<style scoped>
/* 普通页面由各自的 page-shell 控制留白，这里只负责排布；控制台才接管间距 */
.content-row {
    display: flex;
    width: 100%;
    align-items: flex-start;
    gap: 0;
}

.content-row.is-console {
    max-width: var(--app-narrow-max);
    margin: 0 auto;
    padding: 20px 16px 40px;
}

.content-body {
    flex: 1;
    width: 100%;
    min-width: 0;
}

@media (max-width: 900px) {
    .content-row {
        flex-direction: column;
        gap: 12px;
    }

    /* 控制台在窄屏也要有边距，否则卡片贴边 */
    .content-row.is-console {
        padding: 14px 14px 28px;
        gap: 12px;
    }
}

.app-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    /* 交给浏览器主滚动条：后退恢复位置、锚点、移动端地址栏收起都是原生的 */
    min-height: 100dvh;
}

/* ---------- 顶栏：磨砂玻璃 ---------- */
.app-nav {
    position: sticky;
    top: 0;
    z-index: 60;
    border-bottom: 1px solid rgb(217 222 216 / 65%);
    background: rgb(251 251 248 / 30%);
    backdrop-filter: blur(14px) saturate(1.6);
}

/* 不支持 backdrop-filter 时退回接近实色的底，保证文字可读 */
@supports not (backdrop-filter: blur(4px)) {
    .app-nav {
        background: rgb(251 251 248 / 97%);
    }
}

.nav-inner {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(220px, 330px) minmax(0, 1fr);
    align-items: center;
    gap: 18px;
    width: 100%;
    max-width: 1620px;
    height: 64px;
    margin: 0 auto;
}

/* 左边 = 品牌 + 媒体库（一级导航）；右边 = 搜索 + 历史 / 任务 / 设置 / 头像 */
.nav-left {
    display: flex;
    align-items: center;
    justify-self: start;
    gap: 2px;
    min-width: 0;
}

.nav-tail {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
}

/* 手机端返回箭头：桌面端不出现；固定尺寸，不被搜索框挤压 */
.nav-back {
    display: none;
    border-color: transparent;
    background: transparent;
}

.brand {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    gap: 10px;
    min-width: 0;
    margin-right: 10px;
    margin-left: 16px;
}

.brand-mark {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 1px solid rgb(20 26 29 / 9%);
    border-radius: 10px;
    background: rgb(255 255 255 / 72%);
    box-shadow: var(--app-shadow-sm);
    color: var(--app-gold);
}

.brand-mark svg {
    width: 24px;
    height: 24px;
    display: block;
}

.brand-copy {
    min-width: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 22px;
    font-weight: 600;
    letter-spacing: 0.01em;
    line-height: 1.2;
    /* 中文字形在行框里偏上，补 1px 才和左侧 logo 的视觉中心齐平 */
    transform: translateY(1px);
}

/* 搜索居中：左导航和右工具各自成组，中间不留一个空洞 */
.nav-search-wrap {
    justify-self: center;
    width: 100%;
}

/* 聚焦只由 GlobalSearch 内部描边体现，这里不要再改宽度（会造成顶栏抖动） */
.nav-search-wrap:focus-within {
    width: 100%;
}

/* 媒体库 / 设置这类文字入口 */
.nav-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 9px;
    /* 入口变多后标签被压成两行，强制单行 */
    white-space: nowrap;
    border-radius: 10px;
    color: var(--app-ink-soft);
    font-size: 13px;
    font-weight: 600;
    transition: background 160ms ease,
    color 160ms ease;
}

.nav-link:hover {
    background: rgb(20 26 29 / 5%);
    color: var(--app-ink);
}

.nav-link.is-active {
    background: rgb(183 121 31 / 10%);
    color: #7a4e0a;
}

/* 键盘聚焦时用金色细环，别用浏览器默认的粗黑框 */
.nav-link:focus-visible,
.avatar-button:focus-visible,
.icon-button:focus-visible {
    outline: 2px solid var(--app-gold-line);
    outline-offset: 2px;
}

.nav-icon {
    width: 16px;
    height: 16px;
    color: currentcolor;
}

.nav-caret {
    width: 13px;
    height: 13px;
    color: var(--app-faint);
    transition: transform 180ms ease;
}

.nav-caret.is-open {
    transform: rotate(180deg);
}

/* 任务入口：图标按钮 + 角标 */
.icon-button {
    position: relative;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--app-ink-soft);
    cursor: pointer;
    transition: background 160ms ease,
    color 160ms ease;
}

.icon-button:hover {
    background: rgb(20 26 29 / 5%);
    color: var(--app-ink);
}

.icon-button svg {
    width: 17px;
    height: 17px;
}

.task-link {
    position: relative;
    border: 0;
    background: transparent;
    cursor: pointer;
}

/* ---------- 账户 / 手机「···」的弹层 ----------
 * 和媒体库、控制台面板同一套：玻璃底来自 .t-popup__content，
 * 行内状态也一致（淡金 hover、金线金底 active），三处菜单看起来是一套东西。
 */
.mini-popup {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: min(198px, calc(100vw - 24px));
    padding: 8px;
}

.mini-popup-head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 6px;
    padding: 6px 8px 12px;
    border-bottom: 1px solid var(--app-line);
}

.mini-popup-copy {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.mini-popup-copy b {
    overflow: hidden;
    color: var(--app-ink);
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.mini-popup-copy small {
    color: var(--app-faint);
    font-size: 11px;
}

/* 分组长标签：小号、字距略开，用来分隔「导航」与「偏好与账户」 */
.mini-popup-label {
    padding: 6px 9px 3px;
    color: var(--app-faint);
    font-size: 10px;
    letter-spacing: 0.06em;
}

.popup-item {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    padding: 7px 9px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: var(--app-ink-soft);
    font-size: 13px;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    transition: background 0.16s ease,
    color 0.16s ease;
}

.popup-item:hover {
    background: rgb(183 121 31 / 8%);
    color: var(--app-ink);
}

.popup-item.is-active {
    background: var(--app-gold-wash);
    box-shadow: inset 0 0 0 1px var(--app-gold-line);
    color: var(--app-gold-ink);
}

.popup-item.is-danger {
    color: var(--app-danger);
}

.popup-item.is-danger:hover {
    background: var(--app-danger-soft);
    color: var(--app-danger);
}

.popup-icon {
    flex: none;
    width: 16px;
    height: 16px;
    color: currentcolor;
}

.popup-divider {
    height: 1px;
    margin: 6px 4px;
    background: var(--app-line);
}

.task-badge.is-inline {
    position: static;
    margin-left: auto;
}

.task-badge {
    position: absolute;
    top: 2px;
    right: 2px;
    min-width: 14px;
    padding: 0 3px;
    border-radius: 999px;
    background: var(--app-gold);
    color: #241505;
    font-family: var(--font-mono);
    font-size: 9px;
    font-style: normal;
    font-weight: 700;
    line-height: 14px;
    text-align: center;
}

.work-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    margin-right: 4px;
    padding: 0 9px;
    border: 1px solid var(--app-gold-line);
    border-radius: 999px;
    background: rgb(255 255 255 / 62%);
    color: #7a4e0a;
    font-size: 11px;
}

.work-chip i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--app-gold);
    box-shadow: 0 0 0 4px rgb(183 121 31 / 14%);
    animation: pulse 1.8s ease-in-out infinite;
}

@keyframes pulse {
    50% {
        opacity: 0.45;
    }
}

/* 头像 */
.avatar-button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 6px 3px 3px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    cursor: pointer;
    transition: background 160ms ease;
}

.avatar-button:hover {
    background: rgb(20 26 29 / 4%);
}

.avatar-initials.is-lg {
    width: 36px;
    height: 36px;
    font-size: 15px;
}

.avatar-initials {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--app-gold-soft);
    color: var(--app-gold-ink);
    font-size: 13px;
    font-weight: 600;
}

/* 自定义头像铺满圆形；没有头像时退回首字母 */
.avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

/* 顶栏主题切换 */
.theme-toggle {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--app-muted);
    font-size: 17px;
    cursor: pointer;
    transition: background 160ms ease,
    color 160ms ease;
}

.theme-toggle:hover {
    background: var(--app-surface-soft);
    color: var(--app-ink);
}

.theme-toggle:focus-visible {
    outline: 2px solid var(--app-gold);
    outline-offset: 2px;
}

/* ---------- 下拉面板（与顶栏同一套玻璃质感） ---------- */

/* 玻璃底、圆角、描边都由 .t-popup__content 提供，这里只留内边距 */
.nav-panel {
    padding: 6px 0;
}

.lib-panel {
    width: min(700px, calc(100vw - 24px));
}

.panel-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 6px 10px;
    border-bottom: 1px solid var(--app-line);
    color: var(--app-faint);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.12em;
}

.panel-link {
    color: var(--app-muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0;
}

.panel-link:hover {
    color: var(--app-gold);
}

.lib-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    max-height: 56vh;
    overflow-y: auto;
    padding: 8px 0 6px;
}

/* 控制台面板：两列网格，每项一行标题 + 一行说明 */
.console-panel {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    width: min(430px, calc(100vw - 24px));
}

.console-cell {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 10px;
    border-radius: 10px;
    color: var(--app-ink-soft);
    transition: background 0.16s ease,
    color 0.16s ease;
}

/* 悬停/选中与媒体库面板同一套：淡金底 + 金色内描边，两处菜单看起来是一家的 */
.console-cell:hover {
    background: rgb(183 121 31 / 8%);
    color: var(--app-ink);
}

.console-cell.is-active {
    background: var(--app-gold-wash);
    box-shadow: inset 0 0 0 1px var(--app-gold-line);
    color: var(--app-gold-ink);
}

.console-cell.is-active .console-icon {
    color: var(--app-gold-ink);
}

.console-cell.is-active .console-copy small {
    color: var(--app-gold-ink);
    opacity: 0.72;
}

.console-icon {
    flex: none;
    color: var(--app-muted);
    font-size: 17px;
}

.console-copy {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    line-height: 1.3;
}

.console-copy b {
    font-size: 13px;
    font-weight: 600;
}

.console-copy small {
    color: var(--app-faint);
    font-size: 10px;
}

.lib-cell {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px;
    border-radius: 11px;
    transition: background 150ms ease;
}

.lib-cell:hover {
    background: rgb(183 121 31 / 8%);
}

/* 当前所在的库：金线内描边 + 淡金底，一眼能看出「你在这儿」 */
.lib-cell.is-active {
    background: var(--app-gold-wash);
    box-shadow: inset 0 0 0 1px var(--app-gold-line);
}

.lib-cell.is-active .lib-meta b {
    color: var(--app-gold-ink);
}

.lib-thumb {
    position: relative;
    display: grid;
    place-items: center;
    flex: 0 0 76px;
    width: 76px;
    height: 46px;
    overflow: hidden;
    border-radius: 8px;
    background: linear-gradient(150deg, #e7ebe4, #d7ddd5);
    box-shadow: inset 0 0 0 1px rgb(20 26 29 / 6%);
}

.lib-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.lib-thumb.is-uncensored {
    background: linear-gradient(150deg, #dfeae8, #cbdcd8);
}

.lib-thumb.is-mixed {
    background: linear-gradient(150deg, #e6e2ef, #d8d2e4);
}

.lib-thumb-fallback {
    color: rgb(20 26 29 / 34%);
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 700;
}

.lib-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.lib-meta b {
    overflow: hidden;
    color: var(--app-ink);
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.lib-meta small {
    overflow: hidden;
    color: var(--app-muted);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.panel-foot {
    display: flex;
    gap: 4px;
    padding-top: 8px;
    border-top: 1px solid var(--app-line);
}

.foot-link {
    flex: 1;
    padding: 7px 9px;
    border-radius: 8px;
    color: var(--app-muted);
    font-size: 12px;
    text-align: center;
}

.foot-link:hover {
    background: rgb(20 26 29 / 4%);
    color: var(--app-ink);
}

/* ---------- 手机端顶栏组件：桌面端全部隐藏，≤900px 才出现 ---------- */
/* 手机端控件：桌面端全部隐藏，≤900px 才出现 */
.mobile-nav-icon {
    display: none;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    /* 静止状态只给轮廓：原来写死 45% 白，深色下会变成一块亮灰，点了才变暗，观感正好反了 */
    background: transparent;
    color: var(--app-ink-soft);
    cursor: pointer;
    transition: background 160ms ease, color 160ms ease, border-color 160ms ease;
}

.mobile-nav-icon:hover {
    border-color: var(--app-line-strong);
    background: var(--app-surface-soft);
    color: var(--app-ink);
}

/* 菜单开着时和面板里的选中行同一套金：金底 + 金线 + 金字，点下去有回应 */
.mobile-nav-icon.is-open,
.mobile-nav-icon.is-open:hover {
    border-color: var(--app-gold-line);
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
}

.mobile-nav-icon:focus-visible {
    outline: 2px solid var(--app-gold);
    outline-offset: 2px;
}

.mobile-nav-icon svg {
    font-size: 18px;
}

.mobile-back {
    display: grid;
    flex: 0 0 auto;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--app-ink);
    cursor: pointer;
    place-items: center;
}

.mobile-back svg {
    font-size: 20px;
}

/* ---------- 内容区：页面从顶栏下面穿过去 ---------- */
.app-content {
    flex: 1;
    min-width: 0;
}


/*
 * 顶栏已经有 8 个入口 + 主题按钮 + 头像，1500 以下文字会把右侧挤到视口外，
 * 这一档先只留图标（title 里仍有说明），1600 以上才显示文字。
 */
@media (max-width: 1500px) {
    .nav-label {
        display: none;
    }

    .nav-link {
        padding: 0 9px;
    }
}

@media (max-width: 1080px) {

    .nav-link {
        padding: 0 8px;
    }
}

/* 手机端：顶栏压成一行——logo + 搜索图标 + ···；搜索点开后整行切成搜索框 */
@media (max-width: 1000px) {
    .nav-inner {
        display: flex;
        flex-wrap: nowrap;
        align-items: center;
        justify-content: space-between;
        gap: 0;
        height: 56px;
    }

    .nav-left {
        flex: 0 1 auto;
        min-width: 0;
    }

    /* 桌面导航收进「···」抽屉；搜索框保留常驻，占满中间 */
    .nav-tail {
        display: none;
    }

    .nav-search-wrap {
        display: block;
        /* basis 0：宽度只由剩余空间决定，输入框聚焦/清空都不会让顶栏抖动 */
        flex: 1 1 0;
        width: 0;
        min-width: 0;
        margin: 0 4px;
    }

    .mobile-nav-icon {
        display: grid;
        flex: 0 0 auto;
        margin-left: 10px;
        margin-right: 14px;
    }
}

@media (max-width: 640px) {

    /* 非首页的手机顶栏：返回箭头取代 logo */
    .nav-back {
        display: flex;
    }

    .nav-back + .brand {
        display: none;
    }

    .brand-copy small {
        display: none;
    }

    .lib-grid {
        grid-template-columns: 1fr;
    }

    .lib-thumb {
        flex-basis: 64px;
        width: 64px;
        height: 40px;
    }
}
</style>
