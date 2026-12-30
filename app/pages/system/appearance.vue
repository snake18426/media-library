<!-- 站点与外观：系统名称、默认外观、登录验证码。 -->
<template>
    <div class="page-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">外观</h1>
                <p class="page-subtitle">站点名称、默认主题与登录验证码；保存后立即生效。</p>
            </div>
        </header>

        <section class="surface-panel settings-content">
            <div class="form-block">
                <h3>站点信息</h3>
                <TForm :label-width="140" class="settings-form">
                    <TFormItem label="系统名称">
                        <TInput v-model="settings.site.name" placeholder="媒体库" class="site-name-input" />
                        <span class="field-hint">显示在顶栏、登录页与浏览器标题里，最多 40 个字符</span>
                    </TFormItem>
                    <TFormItem label="默认外观">
                        <TSelect v-model="settings.appearance.theme" class="theme-select">
                            <TOption value="system" label="跟随系统" />
                            <TOption value="light" label="亮色" />
                            <TOption value="dark" label="暗色" />
                        </TSelect>
                        <span class="field-hint">用户在「个人设置」里可以自行覆盖</span>
                    </TFormItem>
                </TForm>

                <h3 class="block-sub">登录安全</h3>
                <TForm :label-width="140" class="settings-form">
                    <TFormItem label="图形验证码">
                        <div class="switch-row">
                            <TSwitch v-model="settings.site.captchaEnabled" />
                            <span class="switch-note">{{ settings.site.captchaEnabled ? '登录时需要输入 4 位字符' : '关闭时只校验账号密码' }}</span>
                        </div>
                        <span class="field-hint">用 svg-captcha 生成，5 分钟有效、一次一换；开启后脚本撞库会明显变难</span>
                    </TFormItem>
                </TForm>
                <div class="settings-actions">
                    <TButton theme="primary" :loading="saving" @click="save">
                        <template #icon>
                            <CheckIcon />
                        </template>
                        保存设置
                    </TButton>
                </div>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import { CheckIcon } from 'tdesign-icons-vue-next'

useHead({ title: '外观' })
const { settings, saving, save } = await useSystemSettings('appearance')
</script>

<style scoped>


.block-sub {
    margin: 26px 0 14px;
    padding-top: 20px;
    border-top: 1px solid var(--app-line);
    color: var(--app-ink);
    font-size: 14px;
}

.switch-row {
    display: flex;
    align-items: center;
    gap: 10px;
}

.switch-note {
    color: var(--app-muted);
    font-size: 12px;
}

.settings-form {
    max-width: 880px;
}

.settings-form :deep(.t-form__item) {
    margin-bottom: 14px !important;
}

.settings-form :deep(.t-form__label) {
    color: var(--app-muted);
    font-size: 13px;
}

.settings-form :deep(.t-input),
.settings-form :deep(.t-input-number) {
    border-radius: 9px;
}

.settings-form :deep(.t-form__controls-content) {
    flex-wrap: wrap;
}

.site-name-input {
    width: 260px;
}

.theme-select {
    width: 200px;
}

.settings-actions {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-top: 30px;
    margin-left: 140px;
}
</style>
