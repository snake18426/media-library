<!-- 首次登录改密页：替换默认密码后进入后台。 -->
<template>
    <div class="auth-page">
        <section class="auth-brand">
            <div class="brand-top">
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
                <span class="brand-name">
                    <strong>媒体库</strong>
                    <small>MEDIA LIBRARY</small>
                </span>
            </div>

            <div class="brand-hero">
                <h1>先换一把<br />只属于你的钥匙。</h1>
                <p>默认密码只用于首次进入。设置新密码后，当前设备会保持登录，之后请使用新密码访问。</p>
            </div>

            <div class="security-note">
                <span class="note-rule" />
                <div>
                    <b>密码建议</b>
                    <p>至少 6 位，避免与其他站点复用。密码只以 scrypt 哈希保存在本机 data/auth.json。</p>
                </div>
            </div>

            <div class="brand-foot">本地部署 · 数据只留在你的设备上</div>
        </section>

        <section class="auth-form-side">
            <div class="auth-form">
                <div class="form-heading">
                    <h2>设置新密码</h2>
                    <p>完成后即可开始扫描和整理影片。</p>
                </div>

                <TForm :label-width="0" class="setup-form">
                    <TFormItem label="当前密码">
                        <TInput v-model="oldPassword" type="password" placeholder="默认密码 admin123" size="large" />
                    </TFormItem>
                    <TFormItem label="新密码">
                        <TInput v-model="newPassword" type="password" placeholder="至少 6 位" size="large" />
                    </TFormItem>
                    <TFormItem label="确认新密码">
                        <TInput v-model="confirmPassword" type="password" placeholder="再次输入新密码" size="large" @enter="submit" />
                    </TFormItem>
                    <TFormItem>
                        <TButton theme="primary" block size="large" :loading="isLoading" @click="submit">保存并进入工作台</TButton>
                    </TFormItem>
                </TForm>
            </div>

            <footer class="auth-footer">媒体库 · 本地媒体归档工作台</footer>
        </section>
    </div>
</template>

<script setup lang="ts">
import type { FetchOptions } from 'nuxt/app'
definePageMeta({ layout: false })

const oldPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const isLoading = ref(false)

/** 提交改密：长度 / 两次输入校验，成功后回首页 */
const submit = async () => {
    if (newPassword.value.length < 6) return MessagePlugin.warning('新密码至少 6 位')
    if (newPassword.value !== confirmPassword.value) return MessagePlugin.warning('两次输入的新密码不一致')
    isLoading.value = true
    try {
        const res = await $fetch<ApiResult>('/api/auth/change-password', {
            method: 'POST',
            body: { oldPassword: oldPassword.value, newPassword: newPassword.value }
        } as FetchOptions)
        if (res.error) throw new Error(res.msg)
        await MessagePlugin.success('密码修改成功')
        await navigateTo('/', { replace: true })
    } catch (err) {
        MessagePlugin.error(toErrorMessage(err, '修改失败'))
    } finally {
        isLoading.value = false
    }
}
</script>

<style scoped>
.auth-page {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(420px, 0.85fr);
    min-height: 100vh;
    background: var(--app-surface);
}

.auth-brand {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 48px 56px 36px;
    overflow: hidden;
    background: radial-gradient(circle at 12% 8%, rgb(183 121 31 / 22%), transparent 30%), linear-gradient(145deg, #151c20 0%, #0f1417 62%, #171f22 100%);
    color: #f3f4f0;
}

.auth-brand::after {
    position: absolute;
    right: -120px;
    bottom: -160px;
    width: 420px;
    height: 420px;
    border: 1px solid rgb(255 255 255 / 8%);
    border-radius: 50%;
    content: '';
}

.brand-top {
    display: flex;
    align-items: center;
    gap: 12px;
}

.brand-mark {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 11px;
    background: rgb(255 255 255 / 6%);
    color: #e6b567;
}

.brand-mark svg {
    width: 25px;
    height: 25px;
    display: block;
}

.brand-name {
    display: flex;
    flex-direction: column;
}

.brand-name strong {
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 600;
}

.brand-name small {
    color: rgb(243 244 240 / 42%);
    font-family: var(--font-mono);
    font-size: 11px;
    letter-spacing: 0.15em;
}

.brand-hero {
    max-width: 620px;
    margin: 72px 0 44px;
}

.brand-hero h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(40px, 4.6vw, 64px);
    font-weight: 500;
    letter-spacing: -0.035em;
    line-height: 1.08;
}

.brand-hero p {
    max-width: 46ch;
    margin: 22px 0 0;
    color: rgb(243 244 240 / 56%);
    font-size: 14px;
    line-height: 1.8;
}

.security-note {
    display: flex;
    gap: 16px;
    max-width: 560px;
    padding: 18px 18px 18px 0;
    border-top: 1px solid rgb(255 255 255 / 8%);
}

.note-rule {
    flex: 0 0 2px;
    background: var(--app-gold);
}

.security-note b {
    font-size: 13px;
    font-weight: 600;
}

.security-note p {
    max-width: 42ch;
    margin: 5px 0 0;
    color: rgb(243 244 240 / 46%);
    font-size: 11px;
    line-height: 1.7;
}

.brand-foot {
    color: rgb(243 244 240 / 30%);
    font-size: 11px;
    letter-spacing: 0.04em;
}

.auth-form-side {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 48px clamp(28px, 5vw, 72px) 28px;
}

.auth-form {
    width: 100%;
    max-width: 372px;
    margin: auto;
}

.form-heading h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 30px;
    font-weight: 600;
    letter-spacing: -0.025em;
}

.form-heading p {
    margin: 8px 0 30px;
    color: var(--app-muted);
    font-size: 13px;
}

.setup-form :deep(.t-form__item) {
    margin-bottom: 18px;
}

.setup-form :deep(.t-form__label) {
    padding-bottom: 6px;
    color: var(--app-ink-soft);
    font-size: 13px;
    font-weight: 600;
}

.setup-form :deep(.t-input) {
    height: 46px;
    border-color: var(--app-line);
    background: var(--app-surface);
}

.setup-form :deep(.t-button) {
    height: 46px;
    margin-top: 4px;
}

.auth-footer {
    margin-top: auto;
    padding-top: 36px;
    color: var(--app-faint);
    font-size: 11px;
    text-align: center;
}

@media (max-width: 900px) {
    .auth-page {
        grid-template-columns: 1fr;
    }

    .auth-brand {
        display: none;
    }

    .auth-form-side {
        min-height: 100vh;
        padding: 32px 22px 24px;
        background: radial-gradient(circle at 50% 0%, rgb(183 121 31 / 10%), transparent 34%), var(--app-surface);
    }

    .auth-form {
        padding: 28px 22px;
        border: 1px solid var(--app-line);
        border-radius: var(--app-radius-xl);
        background: var(--app-surface-raised);
        box-shadow: var(--app-shadow-md);
    }
}
</style>
