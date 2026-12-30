/**
 * 外观主题：system / light / dark。
 * 个人偏好存 localStorage（只影响这台浏览器），系统默认值由后台设置在页面加载时下发。
 */
export type ThemeMode = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'vt-theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

const isMode = (value: unknown): value is ThemeMode => value === 'light' || value === 'dark' || value === 'system'

/**
 * 客户端读本地偏好：localStorage 优先（老用户只有它），没有就退回 cookie。
 * 两者都只记「用户选了什么」，'system' 也算一次明确选择。
 */
const readSaved = (): ThemeMode | null => {
    if (import.meta.server) return null
    const saved = localStorage.getItem(STORAGE_KEY)
    return isMode(saved) ? saved : null
}

export const useTheme = () => {
    /*
     * 主题同时写进 cookie：localStorage 服务端读不到，
     * 只在客户端恢复会导致刷新时先按站点默认渲染（亮色 → 月亮图标、黑色主按钮），
     * 再被脚本改成用户偏好，于是就闪一下。cookie 让 SSR 直接输出最终外观。
     */
    const saved = useCookie<ThemeMode>('vt-theme', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', default: () => 'system' })
    /** 算好的最终外观（含跟随系统）：服务端只认它，才能一次渲染到位 */
    const resolvedCookie = useCookie<'1' | '0'>('vt-dark', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
    const mode = useState<ThemeMode>('vt-theme-mode', () => (isMode(saved.value) ? saved.value : 'system'))
    const systemDark = useState<boolean>('vt-theme-system-dark', () => false)
    /*
     * 首帧外观快照：由 app.vue 在 SSR 阶段算好写进来（它已经读了 cookie 与站点默认值）。
     * 客户端第一次渲染就能拿到同一个值，于是「<html class="dark">」「月亮/太阳图标」「主按钮配色」
     * 三者在同一帧里就一致，不会出现先月亮后太阳、先黑后金。
     */
    const initialDark = useState<boolean | null>('vt-theme-initial-dark', () => null)
    /** 客户端接管（onMounted）后置 true，之后只用实时计算结果 */
    const live = useState<boolean>('vt-theme-live', () => false)
    /** 系统默认主题：由 app.vue 在 SSR 阶段写入共享状态 */
    const systemDefault = useDefaultTheme()

    const resolved = computed<'light' | 'dark'>(() => {
        /* 首帧：直接用服务端算好的结果，与 SSR 输出保持一致 */
        if (!live.value && initialDark.value !== null) return initialDark.value ? 'dark' : 'light'
        const base = mode.value === 'system' ? systemDefault.value : mode.value
        if (base === 'light' || base === 'dark') return base
        return systemDark.value ? 'dark' : 'light'
    })

    const apply = (): void => {
        if (import.meta.server) return
        const root = document.documentElement
        /*
         * 深色只用 html.dark 一个开关：
         * TDesign 的深色 token 挂在 :root.dark 上，项目自己的变量与组件样式也统一用它，
         * 两边同一条件，不会再出现「TDesign 变暗了但顶栏还是浅色」这种半套主题。
         */
        root.classList.toggle('dark', resolved.value === 'dark')
        root.style.colorScheme = resolved.value
        // 记住算好的结果：跟随系统时服务端猜不到，只能靠这条 cookie
        resolvedCookie.value = resolved.value === 'dark' ? '1' : '0'
    }

    const setMode = (next: ThemeMode): void => {
        mode.value = next
        saved.value = next
        if (import.meta.client) localStorage.setItem(STORAGE_KEY, next)
        apply()
    }

    let query: MediaQueryList | null = null
    const onSystemChange = (event: MediaQueryListEvent): void => {
        systemDark.value = event.matches
        apply()
    }

    onMounted(() => {
        mode.value = readSaved() || (isMode(saved.value) ? saved.value : 'system')
        saved.value = mode.value
        query = window.matchMedia(DARK_QUERY)
        systemDark.value = query.matches
        query.addEventListener('change', onSystemChange)
        /* 交接完成：此后 resolved 只认真实的本地偏好与系统状态 */
        live.value = true
        apply()
    })

    onBeforeUnmount(() => {
        query?.removeEventListener('change', onSystemChange)
    })

    watch(resolved, apply)

    return { mode, resolved, systemDefault, setMode }
}
