<!-- 播放：实时转码开关、画质、编码器选择与 ffmpeg 状态。 -->
<template>
    <div class="page-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">播放</h1>
                <p class="page-subtitle">实时转码、画质与编码器；改完对新的播放会话生效。</p>
            </div>
        </header>

        <section class="surface-panel settings-content">
            <div class="form-block">
                <h3>实时转码</h3>
                <TForm :label-width="140" class="settings-form">
                    <div class="form-grid">
                        <TFormItem label="默认开启转码">
                            <TSwitch v-model="settings.playbackSettings.transcodeEnabled" :disabled="!transcodeAvailable" />
                            <span class="field-hint">开启后每次播放都走转码；关闭时优先原画，放不了会自动切换</span>
                        </TFormItem>
                        <TFormItem label="转码画质">
                            <TSelect v-model="settings.playbackSettings.quality" :disabled="!transcodeAvailable" class="quality-select">
                                <TOption value="high" label="高" />
                                <TOption value="medium" label="中" />
                                <TOption value="low" label="低" />
                            </TSelect>
                            <span class="field-hint">只影响量化与音频码率；分辨率在下一项单独选</span>
                        </TFormItem>
                        <TFormItem label="最大分辨率">
                            <TSelect v-model="settings.playbackSettings.maxHeight" :disabled="!transcodeAvailable" class="quality-select">
                                <TOption :value="0" label="原画（不缩放）" />
                                <TOption :value="1080" label="1080p" />
                                <TOption :value="720" label="720p" />
                                <TOption :value="480" label="480p" />
                            </TSelect>
                            <span class="field-hint">高于该高度的源会等比缩小，低于的保持原样</span>
                        </TFormItem>
                        <TFormItem label="视频编码器">
                            <TSelect v-model="settings.playbackSettings.encoder" :disabled="!transcodeAvailable" class="quality-select">
                                <TOption value="auto" label="自动（优先硬件）" />
                                <TOption v-for="enc in encoders" :key="enc.id" :value="enc.id" :label="encoderOptionLabel(enc)" :disabled="!enc.available" />
                            </TSelect>
                            <span class="field-hint">硬件编码几乎不吃 CPU</span>
                        </TFormItem>
                    </div>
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

            <div class="form-block">
                <h3>ffmpeg 状态</h3>
                <div class="ffmpeg-status" :class="{ 'is-off': !transcodeAvailable }">
                    <span class="ffmpeg-dot" />
                    <div class="ffmpeg-copy">
                        <strong>{{ transcodeAvailable ? '已就绪' : '未检测到 ffmpeg' }}</strong>
                        <small v-if="transcodeAvailable" class="code-text">{{ ffmpegPath }}</small>
                        <small v-else>安装 ffmpeg 或设置 FFMPEG_PATH 环境变量后重启服务；未安装时只能播放浏览器原生支持的 MP4</small>
                    </div>
                </div>
            </div>

            <div class="form-block">
                <div class="encoder-head">
                    <div>
                        <h3>编码器检测</h3>
                        <p class="encoder-intro">每个编码器都会跑一次试编码；显卡、驱动或 ffmpeg 构建不支持时会标为不可用，转码自动退回 CPU。</p>
                    </div>
                    <TButton variant="outline" size="small" :loading="detecting" @click="reloadEncoders">重新检测</TButton>
                </div>
                <div class="encoder-list">
                    <div v-for="enc in encoders" :key="enc.id" class="encoder-row" :class="{ 'is-off': !enc.available }">
                        <span class="encoder-dot" />
                        <strong class="encoder-name">{{ enc.label }}</strong>
                        <span class="encoder-code code-text">{{ enc.name }}</span>
                        <span class="encoder-note">{{ enc.available ? (enc.hardware ? '可用 · 硬件编码' : '可用 · 软件编码') : enc.reason || '不可用' }}</span>
                    </div>
                    <div v-if="!encoders.length" class="encoder-empty">尚未检测，保存设置或点「重新检测」。</div>
                </div>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import { CheckIcon } from 'tdesign-icons-vue-next'
import type { EncoderInfo } from '../../../server/libs/ffmpeg.ts'

useHead({ title: '播放' })
const { settings, saving, save, transcodeAvailable, ffmpegPath, encoders, detecting, reloadEncoders } =
    await useSystemSettings('playback')

const encoderOptionLabel = (enc: EncoderInfo): string => (enc.available ? enc.label : `${enc.label}（不可用）`)
</script>

<style scoped>


.form-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 4px;
}

.quality-select {
    width: 172px;
}

.ffmpeg-status {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    max-width: 760px;
    padding: 12px 14px;
    border: 1px solid rgb(63 128 84 / 26%);
    border-radius: 12px;
    background: rgb(63 128 84 / 8%);
}

.ffmpeg-status.is-off {
    border-color: var(--app-gold-line);
    background: var(--app-gold-wash);
}

.ffmpeg-status.is-off .ffmpeg-dot {
    background: var(--app-gold);
}

.ffmpeg-dot {
    flex: 0 0 8px;
    width: 8px;
    height: 8px;
    margin-top: 6px;
    border-radius: 50%;
    background: #3f8054;
}

.ffmpeg-copy {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}

.ffmpeg-copy strong {
    color: var(--app-ink);
    font-size: 13px;
}

.ffmpeg-copy small {
    overflow: hidden;
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.6;
    text-overflow: ellipsis;
    word-break: break-all;
}

.encoder-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    max-width: 760px;
    margin-bottom: 12px;
}

.encoder-head h3 {
    margin: 0 0 4px;
}

.encoder-intro {
    max-width: 520px;
    margin: 0;
    color: var(--app-muted);
    font-size: 12px;
    line-height: 1.65;
}

.encoder-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 760px;
}

.encoder-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-raised);
}

.encoder-row.is-off {
    background: rgb(0 0 0 / 2%);
    color: var(--app-faint);
}

.encoder-row.is-off .encoder-dot {
    background: var(--app-line-strong);
}

.encoder-row.is-off .encoder-name {
    color: var(--app-muted);
}

.encoder-row.is-off .encoder-note {
    color: var(--app-faint);
}

.encoder-dot {
    flex: 0 0 7px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #3f8054;
}

.encoder-name {
    min-width: 140px;
    color: var(--app-ink);
    font-size: 13px;
}

.encoder-code {
    flex: 0 0 auto;
    color: var(--app-faint);
    font-size: 11px;
}

.encoder-note {
    margin-left: auto;
    color: var(--app-muted);
    font-size: 11px;
}

.encoder-empty {
    padding: 14px;
    border: 1px dashed var(--app-line);
    border-radius: 10px;
    color: var(--app-faint);
    font-size: 12px;
}

.settings-actions {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-top: 30px;
    margin-left: 140px;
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

.block-sub {
    margin: 26px 0 14px;
    padding-top: 20px;
    border-top: 1px solid var(--app-line);
    color: var(--app-ink);
    font-size: 14px;
}
</style>
