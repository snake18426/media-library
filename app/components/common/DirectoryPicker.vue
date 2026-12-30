<!-- 目录选择器：浏览服务器上的目录，给「添加媒体库」用。 -->
<template>
    <TDialog v-model:visible="visible" header="选择目录" width="720" :footer="false" class="dir-dialog">
        <div class="dir-picker">
            <div class="picker-bar">
                <TButton size="small" variant="outline" :disabled="!currentPath || loading" @click="goUp">上级</TButton>
                <div class="crumbs">
                    <button type="button" class="crumb" @click="open('')">此电脑</button>
                    <template v-for="item in crumbs" :key="item.path">
                        <span class="crumb-sep">/</span>
                        <button type="button" class="crumb" @click="open(item.path)">{{ item.label }}</button>
                    </template>
                </div>
                <TLink hover="color" :loading="loading" @click="reload">刷新</TLink>
            </div>

            <!-- 起点：盘符 / 根目录 -->
            <div v-if="!currentPath" class="drive-grid">
                <button v-for="drive in drives" :key="drive" type="button" class="drive-card" @click="open(drive)">
                    <HardDiskStorageIcon />
                    <span>{{ drive }}</span>
                </button>
                <div v-if="!drives.length" class="dir-empty">没有可访问的磁盘</div>
            </div>

            <!-- 子目录列表：单击选中、双击进入 -->
            <div v-else class="dir-list">
                <button
                    v-for="entry in entries"
                    :key="entry.path"
                    type="button"
                    class="dir-row"
                    :class="{ 'is-selected': entry.path === selected }"
                    @click="selected = entry.path"
                    @dblclick="open(entry.path)"
                >
                    <FolderIcon />
                    <span class="dir-name">{{ entry.name }}</span>
                </button>
                <div v-if="!entries.length" class="dir-empty">这个目录下没有子目录，可以直接选用</div>
            </div>

            <p v-if="error" class="dir-error">{{ error }}</p>

            <footer class="picker-foot">
                <span class="picked" :title="selected || currentPath">{{ selected || currentPath || '尚未进入任何目录' }}</span>
                <div class="foot-actions">
                    <TButton variant="outline" size="small" @click="visible = false">取消</TButton>
                    <TButton theme="primary" size="small" :disabled="!(selected || currentPath)" @click="confirm">使用此目录</TButton>
                </div>
            </footer>
        </div>
    </TDialog>
</template>

<script setup lang="ts">
import { FolderIcon, HardDiskStorageIcon } from 'tdesign-icons-vue-next'

const visible = defineModel<boolean>('visible', { required: true })
/** 传入当前已填的目录，打开时直接定位过去 */
const props = withDefaults(defineProps<{ initialPath?: string }>(), { initialPath: '' })
const emit = defineEmits<{ select: [path: string] }>()

const currentPath = ref('')
const parent = ref<string | null>(null)
const drives = ref<string[]>([])
const entries = ref<{ name: string; path: string }[]>([])
const selected = ref('')
const loading = ref(false)
const error = ref('')

/** Windows 用反斜杠、其它平台用正斜杠；面包屑按当前路径自己拼 */
const isWindowsPath = (value: string): boolean => /^[a-zA-Z]:[\\/]/.test(value)

const crumbs = computed(() => {
    const value = currentPath.value
    if (!value) return []
    const win = isWindowsPath(value)
    const parts = value.split(win ? /\\/ : /\//).filter(Boolean)
    const result: { label: string; path: string }[] = []
    if (!win && value.startsWith('/')) result.push({ label: '/', path: '/' })
    let acc = win ? '' : ''
    for (const part of parts) {
        acc = win ? `${acc}${part}\\` : `${acc === '' && value.startsWith('/') ? '' : acc}/${part}`
        result.push({ label: part, path: acc })
    }
    return result
})

const load = async (target: string): Promise<void> => {
    loading.value = true
    error.value = ''
    const res = await httpGet<{ path: string; parent: string | null; drives: string[]; entries: { name: string; path: string }[] }>('/api/fs/browse', {
        path: target
    })
    loading.value = false
    if (res.error) {
        error.value = res.msg || '读取目录失败'
        return
    }
    currentPath.value = res.path
    parent.value = res.parent
    drives.value = res.drives || []
    entries.value = res.entries || []
    selected.value = res.path
}

const open = (target: string): void => {
    const value = target || props.initialPath || ''
    void load(value)
}
const reload = (): void => void load(currentPath.value)
const goUp = (): void => {
    if (parent.value) void load(parent.value)
}

const confirm = (): void => {
    const picked = selected.value || currentPath.value
    if (!picked) return
    emit('select', picked)
    visible.value = false
}

// 每次打开都回到传入的初始目录，避免记住上一次的临时浏览位置
watch(visible, (openFlag) => {
    if (openFlag) {
        selected.value = ''
        error.value = ''
        open(props.initialPath || '')
    }
})
</script>

<style scoped lang="less">
.dir-picker {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 380px;
}

.picker-bar {
    display: flex;
    align-items: center;
    gap: 10px;
}

.crumbs {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    min-width: 0;
    padding: 4px 8px;
    border: 1px solid var(--app-line);
    border-radius: 8px;
    background: var(--app-surface-soft);
}

.crumb {
    max-width: 180px;
    overflow: hidden;
    padding: 2px 4px;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--app-ink-soft);
    font-family: var(--font-mono);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
}

.crumb:hover {
    background: var(--app-surface-soft);
    color: var(--app-ink);
}

.crumb-sep {
    color: var(--app-faint);
    font-size: 11px;
}

.drive-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 10px;
}

.drive-card {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 14px 12px;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-raised);
    color: var(--app-ink);
    font-family: var(--font-mono);
    font-size: 13px;
    cursor: pointer;
}

.drive-card:hover {
    border-color: var(--app-gold-line);
}

.drive-card svg {
    color: var(--app-gold);
    font-size: 18px;
}

.dir-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 300px;
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--app-line);
    border-radius: 10px;
    background: var(--app-surface-raised);
}

.dir-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border: none;
    border-radius: 7px;
    background: none;
    color: var(--app-ink-soft);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
}

.dir-row:hover {
    background: var(--app-surface-soft);
}

.dir-row.is-selected {
    background: var(--app-gold-wash);
    color: var(--app-gold-ink);
}

.dir-row svg {
    flex: 0 0 auto;
    color: var(--app-gold);
    font-size: 16px;
}

.dir-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.dir-empty {
    padding: 26px 0;
    color: var(--app-muted);
    font-size: 12px;
    text-align: center;
}

.dir-error {
    margin: 0;
    color: #b23a3a;
    font-size: 12px;
}

.picker-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--app-line);
}

.picked {
    flex: 1;
    overflow: hidden;
    color: var(--app-ink-soft);
    font-family: var(--font-mono);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.foot-actions {
    display: flex;
    gap: 8px;
}
</style>
