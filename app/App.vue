<!-- 应用根组件：维护全局 SSE 连接，登录页 / 设置页断开，其余页面按需重连。 -->
<template>
    <NuxtLayout>
        <NuxtPage />
    </NuxtLayout>
</template>

<script setup lang="ts">
import { initEvents, closeEvents, isEventsOpen } from './composables/events.ts'

const siteName = useSiteName()
const captchaEnabled = useCaptchaEnabled()
const defaultTheme = useDefaultTheme()

/*
 * 站点信息在 SSR 阶段就取一次：
 * 1) 把系统默认外观写成 <html class="dark">，避免「浅色闪一下再变暗」；
 * 2) 系统名称直接渲染进标题与顶栏，不用等客户端请求。
 */
interface SiteAppearance {
    theme?: 'system' | 'light' | 'dark'
    siteName?: string
    captchaEnabled?: boolean
}

const { data: appearance } = await useAsyncData<SiteAppearance | null>('site-appearance', () => $fetch<SiteAppearance>('/api/appearance'), {
    default: () => null
})
if (appearance.value?.siteName) siteName.value = appearance.value.siteName
if (typeof appearance.value?.captchaEnabled === 'boolean') captchaEnabled.value = appearance.value.captchaEnabled
if (appearance.value?.theme === 'light' || appearance.value?.theme === 'dark' || appearance.value?.theme === 'system') defaultTheme.value = appearance.value.theme

useHead({
    titleTemplate: (titleChunk?: string): string => (titleChunk ? `${titleChunk} - ${siteName.value}` : siteName.value)
})

/*
 * 首帧主题用 useServerHead：只写进 SSR 输出，客户端 unhead 不再接管这个属性。
 * 若放在 useHead 里，客户端 unhead 会一直把 class 拉回「系统默认」，
 * 用户个人选了亮色（系统默认暗色）时刷新就被强行改回暗色。
 */
/*
 * 首帧主题必须在解析 HTML 时就是最终值，否则会看到「先亮后暗」：
 * 深浅色切换图标会先出月亮再变太阳，主按钮也会先黑后金。
 * 用户偏好存在 cookie 里（useTheme 写入），这里直接读，SSR 就渲染成最终外观；
 * 没有 cookie 时用后台的站点默认值。跟随系统的情况服务端猜不到，由行内脚本补正。
 */
const themeCookie = useCookie<string>('vt-theme')
const darkCookie = useCookie<string | number>('vt-dark')
const savedMode = themeCookie.value
/*
 * 优先用「算好的最终外观」：跟随系统时的结果只有它记得住。
 * 注意 useCookie 内部用 destr 解码，'1' / '0' 会变成数字 1 / 0，
 * 所以这里必须比字符串，不能写 darkCookie.value === '1'，否则永远不成立。
 */
const resolvedFlag = darkCookie.value === null || darkCookie.value === undefined || darkCookie.value === ''
    ? null
    : String(darkCookie.value)
const initialDark = resolvedFlag !== null ? resolvedFlag === '1' : savedMode === 'dark' || (savedMode !== 'light' && defaultTheme.value === 'dark')

/* 把首帧结果交给 useTheme：SSR 渲染的图标 / 主按钮要和 <html class> 同一次到位 */
useState<boolean | null>('vt-theme-initial-dark', () => null).value = initialDark

useServerHead({
    htmlAttrs: {
        class: initialDark ? 'dark' : ''
    },
    script: [
        {
            // 跟随系统时服务端猜不到，用行内脚本在首帧前补正（先看用户选择，再看系统）
            innerHTML: `(function(){try{var m=localStorage.getItem('vt-theme');if(!m){var c=document.cookie.match(/(?:^|; ?)vt-theme=(light|dark|system)/);m=c?c[1]:'system'}var d=window.matchMedia('(prefers-color-scheme: dark)').matches;var r=m==='system'?(d?'dark':'light'):m;var e=document.documentElement;e.classList.toggle('dark',r==='dark');e.style.colorScheme=r}catch(e){}})()`,
            tagPosition: 'head'
        }
    ]
})

const route = useRoute()
const notice = useNotice()
const scanState = useScanState()
const movieList = useMovieList()
const waitVideoList = useWaitVideoList()
const listRevision = useListRevision()
const sessionRevision = useSseSessionRevision()

/** 事件回调只读这些响应式状态，避免回调里直接调 Nuxt composable */
const eventDeps = {
    routeName: (): string | undefined => (route.name ? String(route.name) : undefined),
    notice,
    scanState,
    movieList,
    waitVideoList,
    listRevision,
    sessionRevision
}

const init = (): void => {
    const filePath = route.path
    if (filePath === '/login' || filePath === '/setup') {
        closeEvents()
        return
    }
    // 连接仍然可用时不要重建：重复订阅会留下多个连接，同一条消息被消费多次
    if (!isEventsOpen()) initEvents(eventDeps)
}

onMounted(init)
watch(() => route.path, init)
</script>

<style lang="less">
html,
body {
    margin: 0;
    padding: 0;
}
</style>
