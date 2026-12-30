import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
    // 与 flat config 对齐：忽略配置样例、生成目录与静态资源
    ignores: ['config/**', '.nuxt/**', '.output/**', 'assets/**'],
    rules: {
        // bun fmt 默认自闭合 void 元素（<img />），与 ESLint 默认偏好保持一致
        'vue/html-self-closing': ['error', { html: { void: 'always', normal: 'always', component: 'always' } }],
        // 通用弹窗沿用历史文件名 Dialog.vue
        'vue/multi-word-component-names': 'off',
        // Vue 3 支持多根模板：layout 会在 app-shell 之外挂全局弹窗与播放器
        'vue/no-multiple-template-root': 'off'
    },
    languageOptions: {
        globals: {
            useEvent: 'readonly',
            useCookie: 'readonly',
            useRequest: 'readonly',
            useNitroApp: 'readonly',
            setCookie: 'readonly',
            parseCookies: 'readonly',
            getQuery: 'readonly',
            getHeader: 'readonly',
            getCookie: 'readonly',
            getRouterParam: 'readonly',
            getRequestPath: 'readonly',
            getRequestDevice: 'readonly',
            getRequestHeader: 'readonly',
            readBody: 'readonly',
            readFormData: 'readonly',
            sendRedirect: 'readonly',
            defineTask: 'readonly',
            defineNuxtConfig: 'readonly',
            defineNitroPlugin: 'readonly',
            defineEventHandler: 'readonly'
        }
    }
})
