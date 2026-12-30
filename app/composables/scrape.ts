/** 整理页表格列定义与接口地址常量。 */
import type { PrimaryTableCol } from 'tdesign-vue-next'

/**
 * 列宽按可用宽度分档收缩：全列合计 1024px，逐档去掉低优先级列（片商 → 演员 → 背景）。
 * 配合 table-layout="fixed"，保证每列都不会被压成竖排文字。
 */
export const scrapeColumns: PrimaryTableCol<MovieListItem>[] = [
    { type: 'multiple', colKey: 'id', align: 'center', width: 50 },
    {
        title: '文件名',
        colKey: 'FullPath',
        width: 130,
        className: 'text-[12px]',
        sorter: (a: MovieListItem, b: MovieListItem) => a.filePath.localeCompare(b.filePath),
        thClassName: '!font-bold !text-gray-800'
    },
    {
        title: '识别码',
        colKey: 'Number',
        align: 'center',
        width: 150,
        sorter: (a: MovieListItem, b: MovieListItem) => a.code.localeCompare(b.code),
        thClassName: '!font-bold !text-gray-800'
    },
    { title: '片名', colKey: 'Title', align: 'center', width: 130, thClassName: '!font-bold !text-gray-800' },
    { title: '封面', colKey: 'Poster', align: 'center', width: 56, thClassName: '!font-bold !text-gray-800' },
    { title: '背景', colKey: 'Fanart', align: 'center', width: 88, thClassName: '!font-bold !text-gray-800' },
    { title: '发行 / 系列', colKey: 'Series', width: 140, thClassName: '!font-bold !text-gray-800' },
    { title: '演员', colKey: 'Star', align: 'center', width: 140, thClassName: '!font-bold !text-gray-800' },
    { title: '片商', colKey: 'Production', width: 140, thClassName: '!font-bold !text-gray-800' }
]

export const requestUrls = {
    pendingList: '/api/video/list',
    updateCode: '/api/video/edit',
    scan: '/api/video/scan',
    scrape: '/api/video/scrape'
} as const
