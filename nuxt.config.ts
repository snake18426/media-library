import { createRequire } from 'node:module'

const nodeRequire = createRequire(import.meta.url)

// canvas / ffmpeg / ffprobe 由 createRequire 动态加载或运行时 spawn，静态分析看不到，
// 需按包名整包追踪，否则 .node 与 ffmpeg 二进制不会进产物；svg-captcha 运行时读自带字体。
const hasPackage = (name: string): boolean => {
    try {
        nodeRequire.resolve(name)
        return true
    } catch {
        return false
    }
}

// 想用宿主挂载的 ffmpeg（镜像瘦身 ~140MB）时，构建时设 NUXT_BUNDLE_MEDIA_TOOLS=false，
// 运行时再用 FFMPEG_PATH / FFPROBE_PATH 指到挂载路径。
const bundleMediaTools = process.env.NUXT_BUNDLE_MEDIA_TOOLS !== 'false'

export default defineNuxtConfig({
    // 控制台统一收在 /system 下，旧地址直接跳过去（书签、外部链接都还能用）
    routeRules: {
        '/console': { redirect: '/system' },
        '/tasks': { redirect: '/system/tasks' },
        '/settings': { redirect: '/system' },
        '/settings/**': { redirect: '/system/**' }
    },

    css: ['~/assets/css/main.css'],
    postcss: {
        plugins: {
            // TDesign 1.21 的 calc(336px - var(--td-comp-margin-l) * 2 - 0) 会被 postcss-calc 判为无效，
            // 构建时刷 Invalid CSS calculation type 警告；关掉 calc 优化即可，CSS 结果不变。
            cssnano: { preset: ['default', { calc: false }] }
        }
    },
    modules: ['@tdesign-vue-next/nuxt', '@nuxt/eslint'],
    // 导航高亮由各 NuxtLink 的 is-active 自行控制；关掉 vue-router 默认的
    // router-link-active / router-link-exact-active 类，避免 SSR 与客户端 hydration 时
    // 这两个默认类出现/缺失不一致（Hydration class mismatch 告警）。
    router: {
        options: {
            linkActiveClass: '',
            linkExactActiveClass: ''
        }
    },
    app: {
        head: {
            // 可安装到桌面 / 手机主屏；不注册 Service Worker，避免离线缓存旧版本
            link: [
                { rel: 'manifest', href: '/manifest.webmanifest' },
                { rel: 'apple-touch-icon', href: '/icon-192.png' }
            ],
            // 首帧就定主题，避免暗色用户看到一瞬白屏
            script: [
                {
                    innerHTML:
                        "try{var t=localStorage.getItem('vt-theme');var d=document.documentElement.getAttribute('data-theme');if(t==='light'||t==='dark'){d=t}else if(d!=='light'&&d!=='dark'){d=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=d;document.documentElement.style.colorScheme=d}catch(e){}",
                    tagPosition: 'head'
                }
            ],
            meta: [
                { name: 'theme-color', content: '#11181c' },
                { name: 'apple-mobile-web-app-capable', content: 'yes' },
                { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
                { name: 'apple-mobile-web-app-title', content: '媒体库' }
            ]
        }
    },
    devServer: {
        // 默认只监听本机：dev 模式没有鉴权，绑定 0.0.0.0 会把源码和构建错误暴露给同网段。
        // 容器/局域网调试时显式设置 NUXT_DEV_HOST=0.0.0.0，并自行保证网络访问可控。
        host: process.env.NUXT_DEV_HOST || '127.0.0.1',
        port: Number(process.env.NUXT_DEV_PORT) || 9191
    },
    compatibilityDate: '2025-04-19',
    // 只关掉 Nitro v2 的 config 兼容层；imports / h3 等兼容保持开启，
    // 现有 100+ 个 defineEventHandler 写法不用改。
    nitroLegacy: { config: false },
    nitro: {
        // 生产包用 bun 跑（package.json 的 start）。v3 的 node 预设会把 crossws 的 node 适配器
        // 打进去，Bun 下启动直接抛「Using Node.js adapter in an incompatible environment」。
        preset: 'bun',
        // v3 构建选项：v2 的 externals.inline / externals.traceInclude 已不存在。
        // noExternals：Bun 的 node_modules 布局与 pnpm 不同，外部化后相对路径会指向不存在的
        // 虚拟目录，SSR 时找不到 lodash-es 子模块，所以这几个包直接打进产物。
        noExternals: ['tdesign-vue-next', 'tdesign-icons-vue-next', 'lodash-es'],
        // traceDeps：canvas / ffmpeg 通过 createRequire 动态加载，静态分析看不到，按包名整包追踪，
        // 否则 .node 与 ffmpeg 二进制不会进产物。svg-captcha 运行时 readFileSync 读自带字体，
        // 不追踪则登录页 500。
        traceDeps: [
            ...(hasPackage('canvas') ? ['canvas'] : []),
            ...(bundleMediaTools && (hasPackage('ffmpeg-static') || hasPackage('ffprobe-static')) ? ['ffmpeg-static', 'ffprobe-static'] : []),
            'svg-captcha'
        ],
        // 实时推送走 SSE（/api/events/sse），不再启用 WebSocket。
    }
})
