<!-- 整理工具栏：扫描选项、数据源选择与开始扫描 / 整理。 -->
<template>
    <div class="tool-stack">
        <section class="tool-card">
            <header class="tool-head">
                <span class="step-no">01</span>
                <div>
                    <h2>整理目标</h2>
                    <p v-if="library">扫描「{{ library.name }}」，找出还没归档的视频；归档也落在这个目录。</p>
                    <p v-else>还没有媒体库，先去「控制台 · 媒体库」添加一个。</p>
                </div>
            </header>

            <div class="tool-body">
                <div v-if="library" class="target-folder">
                    <span class="target-label">目录</span>
                    <span class="code-text">{{ library.folder }}</span>
                </div>
                <label class="toggle-row">
                    <span>
                        <b>跳过已整理视频</b>
                        <small>已有 NFO 的文件不再重复扫描</small>
                    </span>
                    <t-switch v-model="scanOptions.skipVideosWithNfo" />
                </label>

                <label class="toggle-row">
                    <span>
                        <b>包含图片不全的视频</b>
                        <small>缺少 poster 或 fanart 也纳入列表</small>
                    </span>
                    <t-switch v-model="scanOptions.includeIncompleteImages" />
                </label>

                <div class="field-stack">
                    <span>
                        <b>最小文件大小</b>
                        <small>低于该值的文件视为广告或碎片</small>
                    </span>
                    <TInputNumber v-model="scanOptions.minVideoSizeMB" :min="0" placeholder="100" class="size-input">
                        <template #suffix>MB</template>
                    </TInputNumber>
                </div>

                <div class="tool-actions">
                    <TButton :loading="loading" theme="primary" class="grow" :disabled="!library" @click="scan()">
                        <template #icon><SearchIcon /></template>
                        开始扫描
                    </TButton>

                </div>
            </div>
        </section>

        <section class="tool-card">
            <header class="tool-head">
                <span class="step-no">02</span>
                <div>
                    <h2>刮削与归档</h2>
                    <p>补全资料、生成图片；需要的话再按命名模板归档。</p>
                </div>
            </header>

            <div class="tool-body">
                <div class="field-block">
                    <label>有码数据源</label>
                    <TSelect v-model="scrapeOptions.censoredSource" class="full-select">
                        <TOption value="multi" label="多源（推荐）" />
                        <TOption v-for="source in dataSource.censored" :key="source.name" :value="source.name" :label="source.name + (source.configured ? '' : '（未配置地址）')" />
                    </TSelect>
                </div>

                <div class="field-block">
                    <label>无码数据源</label>
                    <TSelect v-model="scrapeOptions.uncensoredSource" class="full-select">
                        <TOption value="multi" label="多源（推荐）" />
                        <TOption
                            v-for="source in dataSource.uncensored"
                            :key="source.name"
                            :value="source.name"
                            :label="source.name + (source.configured ? '' : '（未配置地址）')"
                        />
                    </TSelect>
                </div>

                <label class="toggle-row">
                    <span>
                        <b>重新刮削已有资料</b>
                        <small>已有 NFO 也重新抓取并覆盖，用于更新元数据</small>
                    </span>
                    <t-switch v-model="scrapeOptions.forceRescrape" />
                </label>

                <label class="toggle-row">
                    <span>
                        <b>按模板重命名</b>
                        <small>关掉后只补资料与图片，视频留在原目录、目录名不改</small>
                    </span>
                    <t-switch v-model="scrapeOptions.applyRename" />
                </label>

                <label class="toggle-row">
                    <span>
                        <b>删除原始文件夹</b>
                        <small>{{ scrapeOptions.applyRename ? '目录内无视频或仅剩小于 100MB 的文件时删除' : '需先开启「按模板重命名」' }}</small>
                    </span>
                    <t-switch v-model="scrapeOptions.deleteSourceFolder" :disabled="!scrapeOptions.applyRename" />
                </label>

                <div class="tool-actions">
                    <TButton :loading="loading" theme="primary" class="grow" @click="scrape()">
                        <template #icon><CheckRectangleIcon /></template>
                        开始整理
                    </TButton>
                    <TButton :loading="loading" variant="outline" class="clear-btn" @click="openSettings()">
                        <template #icon><SettingIcon /></template>
                        设置
                    </TButton>
                </div>
            </div>
        </section>

        <p class="rail-note">本次参数默认取自系统设置，在这里改动只影响本次任务；命名模板与数据源地址请到「设置」里修改。</p>
    </div>
</template>

<script setup lang="ts">
import { requestUrls } from '../../composables/scrape.ts'
import { CheckRectangleIcon, SearchIcon, SettingIcon } from 'tdesign-icons-vue-next'

const props = defineProps<{
    /** 当前整理的目标媒体库：源目录与归档目录都是它 */
    library?: Library | null
}>()

const pendingList = useWaitVideoList()
const loading = useLoading()

// 本次任务的参数：初始值取系统设置里的默认值，页面上修改只影响这一次，不回写配置
const scanOptions = ref({
    skipVideosWithNfo: true,
    includeIncompleteImages: true,
    minVideoSizeMB: 100
})
const scrapeOptions = ref({
    censoredSource: 'multi',
    uncensoredSource: 'multi',
    deleteSourceFolder: true,
    applyRename: true,
    forceRescrape: false
})

const dataSource = ref<{ censored: DataSourceInfo[]; uncensored: DataSourceInfo[] }>({ censored: [], uncensored: [] })
onMounted(async () => {
    try {
        dataSource.value = await $fetch<{ censored: DataSourceInfo[]; uncensored: DataSourceInfo[] }>('/api/datasources')
    } catch {
        /* 使用空列表 */
    }
    /*
     * 用系统设置初始化本次参数，避免页面与设置页各有一套硬编码默认值。
     * 注意扫描选项与重命名是两组设置（两个接口各管一组）：
     * 只取 /api/settings/scrape 的话，deleteSourceFolder / applyFolderRename 会是 undefined，
     * 开关看起来全部关掉、任务参数也跟着变成 false。
     */
    try {
        const [basic, rename] = await Promise.all([
            $fetch<{ scrapeSettings: Partial<ScrapeSettings> }>('/api/settings/scrape'),
            $fetch<{ scrapeSettings: Partial<ScrapeSettings> }>('/api/settings/rename')
        ])
        const scanSettings = basic.scrapeSettings
        if (scanSettings) {
            scanOptions.value.skipVideosWithNfo = scanSettings.skipVideosWithNfo ?? true
            scanOptions.value.includeIncompleteImages = scanSettings.includeIncompleteImages ?? true
            scanOptions.value.minVideoSizeMB = scanSettings.minVideoSizeMB ?? 100
        }
        const renameSettings = rename.scrapeSettings
        if (renameSettings) {
            if (typeof renameSettings.deleteSourceFolder === 'boolean') scrapeOptions.value.deleteSourceFolder = renameSettings.deleteSourceFolder
            if (typeof renameSettings.applyFolderRename === 'boolean') scrapeOptions.value.applyRename = renameSettings.applyFolderRename
        }
    } catch {
        /* 保留内置默认值 */
    }
})

/*
 * 删除原始文件夹依赖「按模板重命名」：文件没搬走就删原目录，等于把片源删了。
 * 关掉重命名时一并把它置否，避免带着一个无效参数发任务。
 */
watch(
    () => scrapeOptions.value.applyRename,
    (renamed) => {
        if (!renamed) scrapeOptions.value.deleteSourceFolder = false
    }
)

/** 发起扫描任务，并清空旧列表 */
const scan = async () => {
    pendingList.value = []
    loading.value = true
    if (!props.library) return MessagePlugin.error('请先添加媒体库')
    const res = await httpPost(requestUrls.scan, { libraryId: props.library.id, options: scanOptions.value })
    loading.value = false
    if (res.error) {
        return MessagePlugin.error(res.msg)
    }
    await MessagePlugin.success(res.msg)
}

const selectedPendingList = useSelectWaitVideoList()
/** 发起整理任务：把选中行 id 与整理参数一起提交 */
const scrape = async () => {
    if (!selectedPendingList.value.length) {
        return MessagePlugin.error('请选择要处理的文件！')
    }
    loading.value = true
    if (!props.library) return MessagePlugin.error('请先添加媒体库')
    const res = await httpPost(requestUrls.scrape, {
        ...scrapeOptions.value,
        libraryId: props.library.id,
        list: selectedPendingList.value
    })
    loading.value = false
    if (res.error) {
        return MessagePlugin.error(res.msg)
    }
    await MessagePlugin.success(res.msg)
}
/** 打开系统设置：目录、命名模板、数据源地址等持久配置都在那里维护 */
const openSettings = () => navigateTo('/settings')
</script>

<style scoped lang="less">
.tool-stack {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

/* 说明本次参数与系统设置的边界，避免两处各改一套 */
.target-folder {
    display: flex;
    gap: 8px;
    align-items: baseline;
    padding: 8px 10px;
    border: 1px solid var(--app-line);
    border-radius: 9px;
    background: var(--app-surface-soft);
    font-size: 11px;
}

.target-label {
    flex: none;
    color: var(--app-faint);
}

.rail-note {
    margin: 0;
    padding: 0 4px;
    color: var(--app-faint);
    font-size: 11px;
    line-height: 1.65;
}

.tool-card {
    overflow: hidden;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-lg);
    background: var(--app-surface-raised);
    box-shadow: var(--app-shadow-sm);
}

.tool-head {
    display: flex;
    gap: 12px;
    padding: 16px 18px 14px;
    border-bottom: 1px solid var(--app-line);
    background: linear-gradient(180deg, #fdfdfb, #f8f9f6);
}

.step-no {
    flex: 0 0 auto;
    color: var(--app-gold);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.05em;
}

.tool-head h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 600;
    letter-spacing: -0.01em;
}

.tool-head p {
    margin: 3px 0 0;
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.5;
}

.tool-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px 18px 18px;
}

.toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
}

/* 数字字段改为纵向排布：说明文字保持整行，输入框也不会被面板宽度挤压 */
.field-stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.toggle-row > span,
.field-stack > span {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.toggle-row b,
.field-stack b {
    color: var(--app-ink-soft);
    font-size: 13px;
    font-weight: 600;
}

.toggle-row small,
.field-stack small {
    margin-top: 1px;
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.5;
}

.field-stack.is-disabled {
    opacity: 0.55;
}

.field-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.field-block label {
    color: var(--app-ink-soft);
    font-size: 11px;
    font-weight: 600;
}

.full-select {
    width: 100%;
}

/* row 模式自带左右加减按钮（各约 32px），宽度不足会把数字截断，例如 100 只剩 “1.” */
.size-input {
    flex: 0 0 auto;
    width: 168px;
}

.size-input :deep(.t-input-number__decrease),
.size-input :deep(.t-input-number__increase) {
    flex: 0 0 30px;
}

.size-input :deep(.t-input__suffix) {
    flex: 0 0 auto;
    white-space: nowrap;
}

.tool-actions {
    display: flex;
    gap: 8px;
    padding-top: 2px;
}

.grow {
    flex: 1;
}

.clear-btn {
    flex: 0 0 auto;
}

.tool-card :deep(.t-input-number) {
    border-radius: 9px;
}

.tool-card :deep(.t-select) {
    border-radius: 9px;
}

@media (max-width: 420px) {
    .tool-head,
    .tool-body {
        padding-right: 14px;
        padding-left: 14px;
    }
}
</style>
