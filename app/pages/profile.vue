<!-- 个人设置：昵称与头像 + 修改密码 + 退出登录。 -->
<template>
    <div class="page-shell is-narrow">
        <header class="page-header">
            <div>
                <h1 class="page-title">个人设置</h1>
                <p class="page-subtitle">昵称与头像决定顶栏显示；密码改完当前会话仍然有效。</p>
            </div>
        </header>

        <section class="surface-panel settings-content">
            <!-- 账号 -->
            <div class="form-block">
                <h3>账号</h3>
                <div class="profile-head">
                    <!-- TAvatar 带图片时服务端渲染成 span、客户端渲染成 div，包一层 ClientOnly 免得 hydration 报错 -->
                    <ClientOnly>
                        <TAvatar :image="profile.avatar || undefined" size="56px" class="profile-avatar">{{ initials }}</TAvatar>
                        <!-- SSR 阶段 profile 还没加载，别渲染首字母，否则首帧文字与服务端不一致 -->
                        <template #fallback>
                            <span class="profile-avatar is-placeholder" />
                        </template>
                    </ClientOnly>
                    <div class="profile-copy">
                        <b>{{ displayName }}</b>
                        <small>{{ profile.username || 'admin' }} · 本机账号</small>
                    </div>
                    <div class="avatar-edit">
                        <TUpload
                            theme="custom"
                            :auto-upload="false"
                            accept="image/*"
                            :size-limit="{ size: 4, unit: 'MB', message: '头像不能超过 4MB' }"
                            @select-change="onAvatarSelect"
                        >
                            <TButton size="small" variant="outline">上传图片</TButton>
                        </TUpload>
                        <TButton v-if="profile.avatar" size="small" variant="outline" @click="removeAvatar">移除</TButton>
                    </div>
                </div>

                <TForm :label-width="140" class="settings-form">
                    <TFormItem label="昵称">
                        <div class="field-stack">
                            <TInput v-model="nameForm" :maxlength="24" placeholder="显示在顶栏与账户菜单" />
                            <span class="field-hint">留空则用登录名</span>
                        </div>
                    </TFormItem>
                </TForm>
                <div class="form-actions">
                    <TButton theme="primary" :loading="savingProfile" @click="saveProfile">保存</TButton>
                </div>
            </div>

            <!-- 安全 -->
            <div class="form-block">
                <h3>修改密码</h3>
                <TForm :label-width="140" class="settings-form">
                    <TFormItem label="原密码">
                        <TInput v-model="passwordForm.oldPassword" type="password" />
                    </TFormItem>
                    <TFormItem label="新密码">
                        <TInput v-model="passwordForm.newPassword" type="password" placeholder="至少 6 位" />
                    </TFormItem>
                    <TFormItem label="确认新密码">
                        <TInput v-model="passwordForm.confirmPassword" type="password" />
                    </TFormItem>
                </TForm>
                <div class="form-actions">
                    <TButton variant="outline" :loading="changing" @click="changePassword">修改密码</TButton>
                </div>
            </div>

            <!-- 会话 -->
            <div class="form-block">
                <h3>会话</h3>
                <p class="block-note">退出后需要重新登录；正在进行的任务不受影响，服务端会继续跑完。</p>
                <div class="form-actions">
                    <TButton variant="outline" theme="danger" @click="logout">
                        <template #icon><LogoutIcon /></template>
                        退出登录
                    </TButton>
                </div>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import { LogoutIcon } from 'tdesign-icons-vue-next'

useHead({ title: '个人设置' })

const profile = useProfileState()
/** 顶栏显示用：有昵称用昵称，没有就用登录名 */
const displayName = computed(() => profile.value.displayName || profile.value.name || profile.value.username || 'admin')
const initials = computed(() => (displayName.value || 'A').trim().slice(0, 1).toUpperCase())

const nameForm = ref('')
/** 选好但还没保存的新头像（dataURL） */
const pendingAvatar = ref('')
const savingProfile = ref(false)

/** 用 useRequestFetch：SSR 时会带上会话 cookie，否则服务端拿不到昵称，首帧只能渲染成 admin */
const request = useRequestFetch()

const loadProfile = async (): Promise<void> => {
    try {
        const res = (await request<ProfileState>('/api/profile')) || ({} as ProfileState)
        profile.value = { name: res.name || '', displayName: res.displayName || '', username: res.username || '', avatar: res.avatar || '' }
        nameForm.value = profile.value.name
    } catch {
        /* 读不到就保持空，页面照样能改 */
    }
}
await loadProfile()

const onAvatarSelect = (files: File[]): void => {
    const file = files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
        pendingAvatar.value = String(reader.result || '')
    }
    reader.readAsDataURL(file)
}

const removeAvatar = async (): Promise<void> => {
    const res = await httpPost('/api/profile', { removeAvatar: true })
    if (res.error) {
        MessagePlugin.error(res.msg || '移除失败')
        return
    }
    pendingAvatar.value = ''
    await loadProfile()
    MessagePlugin.success('头像已移除')
}

const saveProfile = async (): Promise<void> => {
    savingProfile.value = true
    try {
        const res = await httpPost('/api/profile', {
            name: nameForm.value,
            ...(pendingAvatar.value ? { avatar: pendingAvatar.value } : {})
        })
        if (res.error) {
            MessagePlugin.error(res.msg || '保存失败')
            return
        }
        pendingAvatar.value = ''
        await loadProfile()
        MessagePlugin.success('已保存')
    } finally {
        savingProfile.value = false
    }
}

const passwordForm = ref({ oldPassword: '', newPassword: '', confirmPassword: '' })
const changing = ref(false)
const changePassword = async (): Promise<void> => {
    if (passwordForm.value.newPassword.length < 6) {
        MessagePlugin.warning('新密码至少 6 位')
        return
    }
    if (passwordForm.value.newPassword !== passwordForm.value.confirmPassword) {
        MessagePlugin.warning('两次输入不一致')
        return
    }
    changing.value = true
    try {
        const res = await httpPost('/api/auth/change-password', {
            oldPassword: passwordForm.value.oldPassword,
            newPassword: passwordForm.value.newPassword
        })
        if (res.error) throw new Error(res.msg)
        await MessagePlugin.success('密码已修改')
        passwordForm.value = { oldPassword: '', newPassword: '', confirmPassword: '' }
    } catch (err) {
        MessagePlugin.error(toErrorMessage(err, '修改失败'))
    } finally {
        changing.value = false
    }
}

const logout = async (): Promise<void> => {
    await $fetch('/api/auth/logout', { method: 'POST' })
    await navigateTo('/login', { replace: true })
}
</script>

<style scoped>

.profile-head {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 18px;
}

.profile-copy {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}

.profile-copy b {
    color: var(--app-ink);
    font-size: 15px;
}

.profile-copy small {
    color: var(--app-muted);
    font-size: 11px;
}

.avatar-edit {
    display: flex;
    gap: 8px;
    margin-left: auto;
}

.settings-form {
    /* 版心已经收到 1330，表单铺满即可，不要再缩成 880 让人以为页面没对齐 */
    width: 100%;
}

.field-stack {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
}

.field-hint {
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.5;
}

.form-actions {
    display: flex;
    gap: 8px;
    margin-top: 4px;
    padding-left: 140px;
}

.block-note {
    max-width: 70ch;
    margin: 0 0 12px;
    color: var(--app-muted);
    font-size: 12px;
    line-height: 1.6;
}

@media (max-width: 720px) {
    .profile-head {
        flex-wrap: wrap;
    }

    .avatar-edit {
        margin-left: 0;
        width: 100%;
    }

    .form-actions {
        padding-left: 0;
    }
}
</style>
