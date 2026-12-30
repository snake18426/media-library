/** 服务端单一状态 store：WS 客户端、任务、影片列表与运行时配置。 */
// 单一服务端状态 store。所有 service / api / plugin 只依赖这一处。

import type { GlobalAppState } from '../../types.ts'

export const workStatus = {
    idle: '',
    scanning: 'scanning',
    scanComplete: 'scan-complete',
    scraping: 'scraping',
    updatingActors: 'updating-actors',
    scrapeComplete: 'scrape-complete',
    optimizingMetadata: 'optimizing-metadata'
} as const

export const globalState: GlobalAppState = {
    // 任务队列
    tasks: [],

    // 全部影片：扫描即入库，有码无码混放；未整理的条目 organized = false
    movies: [],
    currentStatus: workStatus.idle,

    // 配置（由插件加载）
    scrapeSettings: {
        skipVideosWithNfo: true,
        minVideoSizeMB: 100,
        includeIncompleteImages: true,
        deleteSourceFolder: true,
        enableFaceCrop: true,
        faceDetectMethod: 0,
        faceConfidence: 20,
        folderNameTemplate: '$识别码 $标题',
        applyFolderRename: true,
        subfolderPerMovie: true,
        sourcePriority: { censored: [], uncensored: [] },
        fieldSources: { censored: {}, uncensored: {} },
        actorSource: 'JAVRATE',
        userAgent: '',
        javrateCookie: '',
        javdbCookie: '',
        javbusCookie: '',
        javlibraryCookie: '',
        AVMOO: '',
        AVSOX: '',
        JAVDB: '',
        JAVBUS: '',
        JAVLIBRARY: '',
        JAVRATE: '',
        GGJAV: '',
        '7MMTV': '',
        AIRAVMN: '',
        JAVMENU: ''
    },
    playbackSettings: {
        transcodeEnabled: false,
        quality: 'medium',
        maxHeight: 0,
        encoder: 'auto'
    },
    appearance: {
        theme: 'system' as const
    },
    site: {
        name: '媒体库',
        captchaEnabled: false
    },
    autoScanSettings: {
        enabled: false,
        time: '03:30',
        libraryIds: []
    },
    excludedGenres: [],
    excludedGenresExact: [],
    excludedGenresFuzzy: [],
    uncensoredCodePatterns: [],
    filenameReplaceRules: []
}
