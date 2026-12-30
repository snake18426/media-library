/**
 * 定时扫描调度：每 30 秒看一眼当前时间，命中设置里的 HH:mm 就建一个「扫描全部库」任务。
 * 每天只触发一次（用 settings 表的 autoScanLastRun 记录），重启不会重复跑。
 */
import { globalState } from '../libs/globalState.ts'
import { createTask } from '../service/taskQueue.ts'
import { readSetting, writeSetting } from '../db/settings.ts'

const TICK_MS = 30_000
const pad = (value: number): string => String(value).padStart(2, '0')

async function tick(): Promise<void> {
    const settings = globalState.autoScanSettings
    if (!settings?.enabled) return

    const now = new Date()
    const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`
    if (clock !== settings.time) return

    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const marker = `${today} ${settings.time}`
    if (readSetting<string>('autoScanLastRun', '') === marker) return

    // 先写标记再建任务：即使建任务失败也不会一分钟内反复尝试
    writeSetting('autoScanLastRun', marker)

    const result = createTask('scan', { mode: 'all', libraryIds: settings.libraryIds })
    if (result.error) {
        console.warn(`[auto-scan] 跳过本次定时扫描：${result.msg}`)
        return
    }
    console.log(`[auto-scan] 已创建定时扫描任务 ${result.taskId}`)
}

export default defineNitroPlugin(() => {
    const timer = setInterval(() => void tick(), TICK_MS)
    // 不要因为这个定时器阻止进程退出
    timer.unref?.()
})
