import type { Component } from 'vue'
import { ChartPieIcon, ControlPlatformIcon, DashboardIcon, PlayCircleIcon, TaskIcon, VideoIcon } from 'tdesign-icons-vue-next'

/** 控制台的一个分区：顶栏下拉、手机端分区条、页面标题都用这一份定义 */
export interface ConsoleSection {
    to: string
    label: string
    hint: string
    icon: Component
    /** 该分区的子页面（子路由）：进到这些地址时，分区本身也该是选中态 */
    aliases?: string[]
}

/** 顺序与页面上的分区顺序一致，第一条是概览（/system 本体） */
export const consoleSections: ConsoleSection[] = [
    { to: '/system', label: '概览', hint: '系统概况', icon: ChartPieIcon },
    { to: '/system/tasks', label: '任务', hint: '队列与日志', icon: TaskIcon },
    { to: '/system/appearance', label: '外观', hint: '名称、主题', icon: DashboardIcon },
    { to: '/system/library', label: '媒体库', hint: '库目录与扫描', icon: VideoIcon },
    { to: '/system/playback', label: '播放', hint: '转码与画质', icon: PlayCircleIcon },
    {
        to: '/system/scrape',
        label: '刮削设置',
        hint: '扫描与数据源',
        icon: ControlPlatformIcon,
        // 刮削设置拆成了五个子页（扫描选项 / 数据源 / 采集 / 重命名 / 封面），
        // 没有 alias 的话进到子页时，顶栏和分区条里一个都不高亮
        aliases: ['/system/scrape/sources', '/system/scrape/collect', '/system/scrape/rename', '/system/scrape/covers']
    }
]

/** 分区是否处于选中态：主地址相等，或落在它的子路由里 */
export const isConsoleSectionActive = (path: string, section: ConsoleSection): boolean =>
    path === section.to || Boolean(section.aliases?.includes(path))

/**
 * 控制台模式：接管的页面不再自己留边距，由 layout 统一排布。
 * 老地址 /stats /tasks /settings 都做了重定向，这里一并认下，重定向那一帧不会闪版式。
 */
export const isConsolePath = (path: string): boolean => /^\/(system|console|tasks|settings|stats)/.test(path)
