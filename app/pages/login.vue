<!-- 登录页：左侧深色舞台讲清这个库是什么，右侧登录卡。视觉取自 design/login-concepts/project-native.html，逻辑与 TDesign 控件保持原样。 -->
<template>
    <div class="auth-page">
        <section class="brief">
            <header class="brief-brand">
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
                <span class="brand-name">{{ siteName }}</span>
            </header>

            <div class="brief-body">
                <h1>把自己的影片目录，<br />变成一个<em>私人媒体库</em></h1>
                <p class="brief-lead">扫描、整理、归档，把散落的影片变成一座随时开门的片库。</p>

                <!-- 大幅插画：扇形展开的影片卡 + 胶片带 + 放映光束 + 星尘；纯装饰 -->
                <div class="brief-art" aria-hidden="true">
                    <svg viewBox="0 0 680 400" xmlns="http://www.w3.org/2000/svg">
                        <defs>
                            <radialGradient id="loginHalo" cx="50%" cy="50%" r="50%">
                                <stop offset="0" stop-color="currentColor" stop-opacity=".3" />
                                <stop offset="1" stop-color="currentColor" stop-opacity="0" />
                            </radialGradient>
                            <linearGradient id="loginCardFill" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0" stop-color="currentColor" stop-opacity=".16" />
                                <stop offset="1" stop-color="currentColor" stop-opacity=".02" />
                            </linearGradient>
                            <linearGradient id="loginBeam" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0" stop-color="currentColor" stop-opacity=".2" />
                                <stop offset="1" stop-color="currentColor" stop-opacity="0" />
                            </linearGradient>
                            <linearGradient id="loginFilmStrip" x1="0" y1="0" x2="1" y2="0">
                                <stop offset="0" stop-color="currentColor" stop-opacity="0" />
                                <stop offset=".5" stop-color="currentColor" stop-opacity=".28" />
                                <stop offset="1" stop-color="currentColor" stop-opacity="0" />
                            </linearGradient>
                            <!-- 一片可复用的影片卡：宽 172 高 210，中心 (0,0) 便于旋转 -->
                            <g id="loginFilmCard">
                                <rect x="-86" y="-105" width="172" height="210" rx="13" fill="url(#loginCardFill)" stroke="currentColor" stroke-opacity=".5" stroke-width="1.6" />
                                <g fill="currentColor" opacity=".45">
                                    <rect x="-72" y="-94" width="11" height="8" rx="1.6" />
                                    <rect x="-51" y="-94" width="11" height="8" rx="1.6" />
                                    <rect x="-30" y="-94" width="11" height="8" rx="1.6" />
                                    <rect x="-9" y="-94" width="11" height="8" rx="1.6" />
                                    <rect x="12" y="-94" width="11" height="8" rx="1.6" />
                                    <rect x="33" y="-94" width="11" height="8" rx="1.6" />
                                    <rect x="54" y="-94" width="11" height="8" rx="1.6" />
                                    <rect x="-72" y="86" width="11" height="8" rx="1.6" />
                                    <rect x="-51" y="86" width="11" height="8" rx="1.6" />
                                    <rect x="-30" y="86" width="11" height="8" rx="1.6" />
                                    <rect x="-9" y="86" width="11" height="8" rx="1.6" />
                                    <rect x="12" y="86" width="11" height="8" rx="1.6" />
                                    <rect x="33" y="86" width="11" height="8" rx="1.6" />
                                    <rect x="54" y="86" width="11" height="8" rx="1.6" />
                                </g>
                                <rect x="-70" y="-70" width="140" height="140" rx="5" fill="none" stroke="currentColor" stroke-opacity=".26" stroke-width="1" />
                            </g>
                        </defs>

                        <!-- 放映光束 + 光晕 -->
                        <path d="M290 0 L390 0 L500 400 L180 400 Z" fill="url(#loginBeam)" />
                        <ellipse cx="340" cy="212" rx="300" ry="176" fill="url(#loginHalo)" />

                        <!-- 星尘 -->
                        <g fill="currentColor">
                            <circle cx="52" cy="58" r="1.8" opacity=".7" />
                            <circle cx="628" cy="44" r="1.5" opacity=".6" />
                            <circle cx="656" cy="176" r="1.9" opacity=".5" />
                            <circle cx="30" cy="214" r="1.4" opacity=".55" />
                            <circle cx="96" cy="344" r="1.6" opacity=".45" />
                            <circle cx="596" cy="330" r="1.7" opacity=".5" />
                            <circle cx="182" cy="34" r="1.2" opacity=".5" />
                            <circle cx="486" cy="52" r="1.3" opacity=".55" />
                            <path d="M74 132 v12 M68 138 h12" stroke="currentColor" stroke-width="1" opacity=".5" />
                            <path d="M614 264 v12 M608 270 h12" stroke="currentColor" stroke-width="1" opacity=".45" />
                        </g>

                        <!-- 底部胶片带，横贯画面 -->
                        <g opacity=".7">
                            <rect x="40" y="352" width="600" height="30" rx="4" fill="none" stroke="url(#loginFilmStrip)" stroke-width="1.4" />
                            <g fill="currentColor" opacity=".38">
                                <rect x="58" y="358" width="10" height="18" rx="2" />
                                <rect x="88" y="358" width="10" height="18" rx="2" />
                                <rect x="118" y="358" width="10" height="18" rx="2" />
                                <rect x="148" y="358" width="10" height="18" rx="2" />
                                <rect x="178" y="358" width="10" height="18" rx="2" />
                                <rect x="208" y="358" width="10" height="18" rx="2" />
                                <rect x="238" y="358" width="10" height="18" rx="2" />
                                <rect x="268" y="358" width="10" height="18" rx="2" />
                                <rect x="298" y="358" width="10" height="18" rx="2" />
                                <rect x="328" y="358" width="10" height="18" rx="2" />
                                <rect x="358" y="358" width="10" height="18" rx="2" />
                                <rect x="388" y="358" width="10" height="18" rx="2" />
                                <rect x="418" y="358" width="10" height="18" rx="2" />
                                <rect x="448" y="358" width="10" height="18" rx="2" />
                                <rect x="478" y="358" width="10" height="18" rx="2" />
                                <rect x="508" y="358" width="10" height="18" rx="2" />
                                <rect x="538" y="358" width="10" height="18" rx="2" />
                                <rect x="568" y="358" width="10" height="18" rx="2" />
                                <rect x="598" y="358" width="10" height="18" rx="2" />
                            </g>
                        </g>

                        <!-- 扇形展开的五张影片卡，中心 (340,205) -->
                        <use href="#loginFilmCard" transform="translate(340 205) rotate(-26) scale(.86)" opacity=".5" />
                        <use href="#loginFilmCard" transform="translate(340 205) rotate(-13) scale(.93)" opacity=".7" />
                        <use href="#loginFilmCard" transform="translate(340 205) rotate(13) scale(.93)" opacity=".7" />
                        <use href="#loginFilmCard" transform="translate(340 205) rotate(26) scale(.86)" opacity=".5" />
                        <!-- 主卡：最前、深色填充 + 播放键；深底上恒用亮金，不随主题反色 -->
                        <g class="art-primary" transform="translate(340 205) rotate(0)">
                            <rect x="-92" y="-112" width="184" height="224" rx="14" fill="#141a1d" fill-opacity=".72" stroke="currentColor" stroke-opacity=".85"
                                  stroke-width="1.8"
                            />
                            <g fill="currentColor" opacity=".58">
                                <rect x="-78" y="-100" width="11" height="8" rx="1.6" />
                                <rect x="-57" y="-100" width="11" height="8" rx="1.6" />
                                <rect x="-36" y="-100" width="11" height="8" rx="1.6" />
                                <rect x="-15" y="-100" width="11" height="8" rx="1.6" />
                                <rect x="6" y="-100" width="11" height="8" rx="1.6" />
                                <rect x="27" y="-100" width="11" height="8" rx="1.6" />
                                <rect x="48" y="-100" width="11" height="8" rx="1.6" />
                                <rect x="-78" y="92" width="11" height="8" rx="1.6" />
                                <rect x="-57" y="92" width="11" height="8" rx="1.6" />
                                <rect x="-36" y="92" width="11" height="8" rx="1.6" />
                                <rect x="-15" y="92" width="11" height="8" rx="1.6" />
                                <rect x="6" y="92" width="11" height="8" rx="1.6" />
                                <rect x="27" y="92" width="11" height="8" rx="1.6" />
                                <rect x="48" y="92" width="11" height="8" rx="1.6" />
                            </g>
                            <path d="M-26 -30 L34 0 L-26 30 Z" fill="currentColor" opacity=".96" />
                            <circle cx="0" cy="0" r="46" fill="none" stroke="currentColor" stroke-opacity=".32" stroke-width="1" />
                            <circle cx="0" cy="0" r="58" fill="none" stroke="currentColor" stroke-opacity=".16" stroke-width="1" />
                        </g>
                    </svg>
                </div>
            </div>
        </section>

        <section class="gate">
            <div class="gate-card">
                <div class="gate-head">
                    <h2>登录</h2>
                    <p class="card-sub">把自己的影片目录，变成一个私人媒体库</p>
                </div>

                <form class="gate-form" @submit.prevent="login">
                    <label class="field">
                        <span class="field-label">账号</span>
                        <TInput v-model="username" size="large" placeholder="账号" clearable @enter="login" />
                    </label>

                    <label class="field">
                        <span class="field-label">密码</span>
                        <TInput
                            ref="passwordRef"
                            v-model="password"
                            size="large"
                            :type="reveal ? 'text' : 'password'"
                            placeholder="密码"
                            @enter="login"
                        >
                            <template #suffixIcon>
                                <button
                                    type="button"
                                    class="reveal"
                                    :title="reveal ? '隐藏密码' : '显示密码'"
                                    :aria-label="reveal ? '隐藏密码' : '显示密码'"
                                    @click.prevent="reveal = !reveal"
                                >
                                    <BrowseOffIcon v-if="reveal" />
                                    <BrowseIcon v-else />
                                </button>
                            </template>
                        </TInput>
                    </label>

                    <label v-if="captchaEnabled" class="field">
                        <span class="field-label">验证码</span>
                        <span class="field-row">
                            <TInput v-model="captchaText" size="large" maxlength="6" placeholder="图中的字符" @enter="login" />
                            <button type="button" class="captcha" title="看不清？换一张" aria-label="更换验证码" @click.prevent="loadCaptcha">
                                <span v-if="!captchaSvg" class="captcha-loading">换一张</span>
                                <!-- eslint-disable-next-line vue/no-v-html -- SVG 由本地服务端生成，不是用户输入 -->
                                <span v-else v-html="captchaSvg" />
                            </button>
                        </span>
                    </label>

                    <TButton theme="primary" size="large" block :loading="isLoading" type="submit">登录</TButton>
                </form>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import type { FetchOptions } from 'nuxt/app'
import { BrowseIcon, BrowseOffIcon } from 'tdesign-icons-vue-next'

definePageMeta({ layout: false })

const username = ref('admin')
const password = ref('')
const reveal = ref(false)
const isLoading = ref(false)
const passwordRef = ref<{ focus?: () => void } | null>(null)

const siteName = useSiteName()
const captchaEnabled = useCaptchaEnabled()
const captchaId = ref('')
const captchaSvg = ref('')
const captchaText = ref('')

/** 验证码：一次性 id + SVG，点图可换一张 */
const loadCaptcha = async (): Promise<void> => {
    captchaText.value = ''
    captchaSvg.value = ''
    try {
        const res = await $fetch<{ id: string; svg: string }>('/api/auth/captcha')
        captchaId.value = res.id
        captchaSvg.value = res.svg
    } catch {
        captchaSvg.value = ''
    }
}

onMounted(async () => {
    if (captchaEnabled.value) await loadCaptcha()
    // 账号通常已经填好，直接把光标放在密码上，少点一次
    passwordRef.value?.focus?.()
})

/** 登录：成功后按 needChangePassword 决定去 /setup 还是首页 */
const login = async () => {
    if (!username.value || !password.value) return MessagePlugin.warning('请输入账号和密码')
    if (captchaEnabled.value && !captchaText.value.trim()) return MessagePlugin.warning('请输入验证码')
    isLoading.value = true
    try {
        const res = await $fetch<{ needChangePassword?: boolean }>('/api/auth/login', {
            method: 'POST',
            body: {
                username: username.value,
                password: password.value,
                captchaId: captchaId.value,
                captchaText: captchaText.value
            }
        } as FetchOptions)
        await MessagePlugin.success('登录成功')
        await navigateTo(res.needChangePassword ? '/setup' : '/', { replace: true })
    } catch (err) {
        MessagePlugin.error(toErrorMessage(err, '登录失败'))
        // 验证码一次一换，失败后必须立刻刷新，否则第二次一定还是错的
        if (captchaEnabled.value) await loadCaptcha()
    } finally {
        isLoading.value = false
    }
}
</script>

<style scoped>
/*
 * 视觉取自 design/login-concepts/project-native.html，token 直接用全局 main.css 的
 * --app-*（含 :root.dark 暗色），这里只写登录页自己的舞台色与布局。
 * 左侧深色块在亮/暗主题下都是登录页自己的舞台，不跟 --app-* 走。
 */
/* 舞台背景铺在 body 上整屏贯通，左右两栏共用；:has 保证离开登录页后自动失效。
 * 深色=放映室（炭黑 + 聚光金晕），浅色=日光胶片（暖白纸面 + 淡金光池），
 * 两套独立设计——换主题时登录页观感明显不同，而不是只把字色反过来。
 */
:global(body:has(.auth-page)) {
    background-attachment: fixed;
}

:global(:root.dark body:has(.auth-page)) {
    background: radial-gradient(ellipse at 42% 46%, rgb(230 181 103 / 12%) 0%, transparent 55%), linear-gradient(155deg, #14191c 0%, #0d1113 55%, #161e21 100%);
}

:global(:root:not(.dark) body:has(.auth-page)) {
    background: radial-gradient(ellipse at 42% 44%, rgb(183 121 31 / 11%) 0%, transparent 52%), radial-gradient(ellipse at 88% 8%, rgb(230 181 103 / 9%) 0%, transparent 40%), linear-gradient(155deg, #fcfaf5 0%, #f5f1e7 55%, #efe9dc 100%);
}

.auth-page {
    --stage-gold: #b7791f; /* 浅色舞台：深金，暖白底上清晰 */
    --stage-ink: #1f2426;
    --stage-ink-soft: rgb(31 36 38 / 66%);
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(400px, 1fr);
    width: 100%;
    max-width: var(--app-page-max);
    min-height: 100vh;
    min-height: 100dvh;
    margin: 0 auto;
    background: transparent;
}

/* ---------- 左：舞台叙事（背景由 body 提供，左右共用） ---------- */
.brief {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 30px;
    padding: 48px 56px 40px;
    overflow: hidden;
    background: transparent;
    color: var(--stage-ink);
    align-items: center;
}

/* 深色舞台：亮金 + 浅字；浅色舞台在 .auth-page 上已给深金/深墨 */
:root.dark .auth-page {
    --stage-gold: #e6b567;
    --stage-ink: #f4f2ec;
    --stage-ink-soft: rgb(244 242 236 / 66%);
}

/* 舞台光：围绕影片卡的径向光晕，无硬边，与 body 背景自然衔接 */
.brief::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 60%, rgb(183 121 31 / 7%) 0%, transparent 62%);
    pointer-events: none;
}

:root.dark .brief::before {
    background: radial-gradient(ellipse at 50% 60%, rgb(230 181 103 / 9%) 0%, transparent 62%);
}

/* 位置与主导航对齐：nav-inner 高64 / 左 padding0 / brand margin-left16，logo 34 垂直居中 */
.brief-brand {
    position: absolute;
    top: 15px;
    left: 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    z-index: 1;
    width: 100%;
}

/* 与主导航 brand-mark 同规格：34px / 圆角10 / 白底72% / 金 svg24 */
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

/* 与主导航 brand-copy 同排版：22px / 1.2 / 600，1px 补正对齐 logo 视觉中心 */
.brand-name {
    color: var(--stage-ink);
    font-family: var(--font-display);
    font-size: 22px;
    font-weight: 600;
    letter-spacing: 0.01em;
    line-height: 1.2;
    transform: translateY(1px);
}

.brief-body {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 0;
    max-width: 720px;
}

.brief-body h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(34px, 3.5vw, 52px);
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1.18;
}

.brief-body h1 em {
    font-style: normal;
    color: var(--stage-gold);
}

.brief-lead {
    max-width: 36em;
    margin: 16px 0 0;
    color: var(--stage-ink-soft);
    font-size: 14px;
    line-height: 1.85;
}

.brief-art {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 660px;
    margin-top: 22px;
    color: var(--stage-gold); /* 插画外层金线随主题：浅=深金，深=亮金 */
}

.brief-art svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
}

/* 主卡深底上的播放键/片孔恒用亮金，深底上才清晰，不随主题反色 */
.brief-art .art-primary {
    color: #e6b567;
}

/* ---------- 右：登录卡 ---------- */
.gate {
    position: relative;
    display: grid;
    padding: 32px;
    background: transparent;
    place-items: center;
}

.gate-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 20px;
    width: 100%;
    max-width: 380px;
    padding: 34px 30px 28px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-lg);
    background: var(--app-surface-raised);
    box-shadow: 0 2px 0 rgb(255 255 255 / 60%) inset, var(--app-shadow-lg);
    overflow: hidden;
}

/* 顶部一道暖金细线，呼应"光从上方来" */
.gate-card::before {
    content: '';
    position: absolute;
    inset: 0 0 auto;
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--app-gold) 45%, var(--app-gold) 55%, transparent);
    opacity: 0.85;
}

:root.dark .gate-card {
    box-shadow: 0 1px 0 rgb(255 255 255 / 6%) inset, 0 30px 70px -30px rgb(0 0 0 / 90%);
}

.gate-head {
    text-align: left;
}

.gate-head h2 {
    margin: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 25px;
    font-weight: 600;
    letter-spacing: -0.02em;
}

.card-sub {
    margin: 6px 0 0;
    color: var(--app-muted);
    font-size: 12.5px;
}

.gate-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.field-label {
    color: var(--app-muted);
    font-size: 12px;
}

.field-row {
    display: flex;
    gap: 8px;
}

.field-row :deep(.t-input) {
    flex: 1;
    min-width: 0;
}

/* TDesign 控件高度对齐方案稿的 46px 视觉节奏（不改组件行为） */
.gate-form :deep(.t-input) {
    height: 46px;
}

.gate-form :deep(.t-button) {
    height: 46px;
}

.reveal {
    display: grid;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--app-faint);
    cursor: pointer;
    place-items: center;
}

.reveal:hover {
    color: var(--app-ink-soft);
}

.captcha {
    display: grid;
    flex: 0 0 118px;
    height: 46px;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--app-line-strong);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-soft);
    cursor: pointer;
    place-items: center;
    transition: border-color 0.18s;
}

.captcha:hover {
    border-color: var(--app-gold);
}

.captcha :deep(svg) {
    width: 100%;
    height: 100%;
}

.captcha-loading {
    color: var(--app-faint);
    font-size: 11px;
}

/* ---------- 1080 档 ---------- */
@media (max-width: 1080px) {
    .brief {
        padding: 44px 40px 36px;
    }

    .gate {
        padding: 32px 36px;
    }

    .brief-body h1 {
        font-size: clamp(32px, 3.6vw, 44px);
    }

    .brief-art {
        max-width: 540px;
    }
}

/* ---------- 手机：单列，舞台在上、登录卡在下 ---------- */
@media (max-width: 900px) {
    .auth-page {
        grid-template-columns: 1fr;
        min-height: 100dvh;
    }

    .brief {
        gap: 40px;
        justify-content: flex-start;
        padding: 11px 16px 22px;
    }

    .brief-brand {
        position: relative;
        top: 0;
        left: 0;
    }

    .brief-body h1 {
        font-size: clamp(20px, 4vw, 34px);
    }

    .brief-lead {
        font-size: 13px;
        margin-top: 12px;
    }

    .brief-art {
        margin-top: 16px;
    }

    .gate {
        padding: 24px 20px 36px;
        place-items: start center;
    }

    .gate-card {
        gap: 18px;
        padding: 26px 20px 22px;
        max-width: none;
    }

    .field-row :deep(.t-input),
    .gate-form :deep(.t-input),
    .gate-form :deep(.t-button),
    .captcha {
        height: 48px;
    }

    .gate-form :deep(.t-input input) {
        font-size: 16px;
    }
}

/* 矮屏桌面：收紧舞台，保证登录卡不被挤出首屏 */
@media (max-height: 760px) and (min-width: 901px) {
    .brief {
        gap: 20px;
        padding-top: 32px;
        padding-bottom: 26px;
    }

    .brief-art {
        max-width: 440px;
        margin-top: 14px;
    }
}
</style>
