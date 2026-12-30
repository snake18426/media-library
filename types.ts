/**
 * 全局类型定义。
 * 注意：对象属性统一使用英文；界面文案保持中文。
 */

/** 影片信息（对应 server/libs/MovieInfo.ts 与 API 响应） */
export interface MovieInfo {
    /** 显示标题（已去掉番号前缀） */
    title: string
    /** 番号 / 识别码，例如 ABP-123 */
    code: string
    /** 剧情简介 */
    plot: string
    /** 发行日期，原始字符串格式 */
    releaseDate: string
    /** 影片时长，通常形如 “120分钟” */
    runtime: string
    /** 系列名 */
    series: string
    /** 导演 */
    director: string
    /** 发行商 */
    studio: string
    /** 制作商 */
    maker: string
    /** 影片评分，来自数据源（如 javrate 的 movie-score-badge），形如 "9.2" */
    score: string
    /** 数据源详情页地址（抓取时写入） */
    sourceUrl: string
    /** 演员列表 */
    actors: string[]
    /** 类别 / 标签列表 */
    genres: string[]
    /** 扫描时所在的原始目录 */
    sourceFolder: string
    /** 扫描时看到的原始文件名（含扩展名） */
    sourceFileName: string
    /** 原始文件的完整路径 */
    filePath: string
    /** 稳定标识：对 filePath 取 MD5，用作图片接口与播放参数 */
    id: string
    /** 对外短标识：数据库自增序号，URL 用它（/movie/1234），零碰撞 */
    uid?: number
    /** 是否已收藏 */
    favorite?: boolean
    /** 视频宽度 / 高度（像素）；由探测任务写入，未探测为 0 */
    width?: number
    height?: number
    /** 原始文件是否位于扫描根目录的子目录中 */
    inSubfolder: boolean
    /** 不含扩展名的文件名 */
    fileName: string
    /** 含点号的扩展名，例如 “.mp4” */
    extension: string
    /** 是否无码片 */
    uncensored: boolean
    /** 文件名带 -U 标记：AI 去码版本，刮削时写入对应 tag */
    aiUncensored: boolean
    /** 文件名带 -C 标记：中文字幕版本，刮削时写入对应 tag */
    chineseSubtitle: boolean
    /** 是否分集视频（CD1/CD2、-1/-2 等） */
    multiPart: boolean
    /** 原目录中是否存在 poster.jpg（封面） */
    hasPoster: boolean
    /** 原目录中是否存在 fanart.jpg（背景） */
    hasFanart: boolean
    /** 原目录中是否同时存在 fanart.jpg 与 poster.jpg（两张齐全） */
    hasImages: boolean
    /** 原目录中是否存在同名 .nfo */
    hasMetadata: boolean
    /** 是否已完成整理（信息与图片齐全） */
    organized: boolean
    /** 整理后的影片目录（可能与 sourceFolder 相同） */
    folder: string
    /** 文件大小，单位字节 */
    fileSize: number
    /** 入库时间（毫秒） */
    addedAt?: number
    /** 背景图远程地址（下载前） */
    fanartUrl: string
    /** 海报图远程地址（下载前） */
    posterUrl: string
}

/** 前端列表 / 详情视图中的影片：在持久化字段之上附加派生字段 */
export interface MovieListItem extends MovieInfo {
    /** 海报缩略图接口地址 */
    posterSrc?: string
    /** 背景缩略图接口地址 */
    fanartSrc?: string
    /** 详情页编辑时的 Base64 海报数据 */
    posterData?: string
    /** 详情页编辑时的 Base64 背景数据 */
    fanartData?: string
    /** 整理失败原因（仅内存态） */
    scrapeError?: string
    /** 扫描指纹（文件大小 + mtime），增量扫描据此跳过未变化的文件 */
    fingerprint?: string
    /** 所属影片库 id；老数据可能为空 */
    libraryId?: number
    /** 本次整理定下的文件名主干（扁平布局用，避免重名覆盖；仅内存） */
    fileBase?: string
    /** 本次采集到的剧照地址（仅内存，下载完就不需要了） */
    gallery?: string[]
    /** 本次采集到的女优头像（仅内存） */
    actorAvatars?: { name: string; avatarUrl?: string }[]
    /** 多源采集到的背景图候选地址，按优先级排序；主地址下载失败时逐个兜底（仅内存） */
    fanartCandidates?: string[]
}

/** 创建空的列表/详情影片对象，避免用 `{}` 作为可变状态的初始值 */
export function createEmptyMovie(): MovieListItem {
    return {
        title: '',
        code: '',
        plot: '',
        releaseDate: '',
        runtime: '',
        series: '',
        director: '',
        studio: '',
        maker: '',
        score: '',
        sourceUrl: '',
        actors: [],
        genres: [],
        sourceFolder: '',
        sourceFileName: '',
        filePath: '',
        id: '',
        inSubfolder: false,
        fileName: '',
        extension: '',
        uncensored: false,
        aiUncensored: false,
        chineseSubtitle: false,
        multiPart: false,
        hasPoster: false,
        hasFanart: false,
        hasImages: false,
        hasMetadata: false,
        organized: false,
        folder: '',
        fileSize: 0,
        fanartUrl: '',
        posterUrl: ''
    }
}

/** 采集过程中的影片信息：code 必填，其余字段由各数据源逐步补齐 */
export type ScrapeInfo = Partial<MovieInfo> & {
    code: string
    searchUrl?: string
    /** 剧照地址（详情页截图），下载到影片目录 extrafanart/ */
    gallery?: string[]
    /** 女优头像地址，下载到 data/actors/ 供详情页与演员页复用 */
    actorAvatars?: { name: string; avatarUrl?: string }[]
}

/** 整理设置（对应 config/scrape-settings.json） */
export interface ScrapeSettings {
    /** 扫描时跳过已有 NFO 的视频 */
    skipVideosWithNfo: boolean
    /** 小于该大小的文件视为非视频 / 广告，单位 MB */
    minVideoSizeMB: number
    /** 扫描时纳入图片不全的视频 */
    includeIncompleteImages: boolean
    /** 整理完成后删除原始文件夹（目录内无剩余大文件时） */
    deleteSourceFolder: boolean
    /** 是否启用基于人脸识别的海报裁剪 */
    enableFaceCrop: boolean
    /** 人脸识别方式（0 = SSD MobileNet） */
    faceDetectMethod: number
    /** 人脸检测置信度阈值，0-100 */
    faceConfidence: number
    /** 影片目录命名模板，支持 $code / $title / $actor / $year */
    folderNameTemplate: string
    /**
     * 每部片一个子目录。
     * 打开：库/模板名/番号.mp4 + 番号.nfo + fanart.jpg + poster.jpg
     * 关闭：库/模板名.mp4 + 模板名.nfo + 模板名-fanart.jpg + 模板名-poster.jpg（整库平铺）
     */
    subfolderPerMovie: boolean
    /**
     * 整理时是否按模板重命名并归档。
     * 关掉之后整理只补资料与图片，视频留在原目录、目录名也不动（适合文件已经摆好位置的库）。
     */
    applyFolderRename: boolean
    /** 多源抓取时的源顺序；空数组表示使用内置注册表顺序 */
    sourcePriority: SourcePriority
    /** 字段级来源（按有码 / 无码分开）；未配置或空列表表示按源顺序自动取值 */
    fieldSources: FieldSources
    /** 演员详情页「补全资料」使用的数据源 */
    actorSource: ActorProfileSource
    /** 抓取数据源时使用的 User-Agent */
    userAgent: string
    /**
     * JavRate 专用 Cookie（浏览器里的 cf_clearance 等）。
     * 站点在 Cloudflare 后面，机房 IP 常被要求过验证；带上一个真实浏览器会话的 Cookie 才能过。
     * 只在 JAVRATE 的请求里发送，不参与其它数据源。
     */
    javrateCookie: string
    /**
     * JAVDB 专用 Cookie（浏览器登录后的 _jdb_session 等）。
     * JAVDB 详情页在部分网络环境下要求登录；可通过设置页的账号密码+验证码登录自动填入，
     * 也可以直接从浏览器复制 Cookie 粘贴。只在 JAVDB 的请求里发送。
     */
    javdbCookie: string
    /** JAVBUS 专用 Cookie（可带用户登录态；默认自动附加 existmag=all） */
    javbusCookie: string
    /** JAVLIBRARY 专用 Cookie（站点在 Cloudflare 后面，需 cf_clearance 等） */
    javlibraryCookie: string
    /** 各数据源站点地址（键名即数据源标识） */
    AVMOO: string
    AVSOX: string
    JAVDB: string
    JAVBUS: string
    JAVLIBRARY: string
    JAVRATE: string
    GGJAV: string
    '7MMTV': string
    AIRAVMN: string
    JAVMENU: string
    /** 仅运行时注入，永不落盘 */
}

/*
 * 刮削设置按设置页拆成五组：扫描选项 / 数据源 / 采集选项 / 重命名 / 封面处理。
 * 每个分组各走一个接口，保存时只提交自己这组键，谁也不会覆盖谁。
 * 五组的并集必须等于 EDITABLE_SCRAPE_FIELDS（有单测盯着，加字段时别漏）。
 * 源目录不再单独配置：整理入口在媒体库里，落地目录就是那个库的 folder。
 */

/** 扫描选项页：扫描范围过滤 */
export const SCRAPE_BASIC_FIELDS = ['skipVideosWithNfo', 'minVideoSizeMB', 'includeIncompleteImages'] as const satisfies readonly (keyof ScrapeSettings)[]

/** 采集选项页：请求标识与各数据源 Cookie */
export const SCRAPE_COLLECT_FIELDS = ['userAgent', 'javrateCookie', 'javdbCookie', 'javbusCookie', 'javlibraryCookie'] as const satisfies readonly (keyof ScrapeSettings)[]

/** 多源抓取页：有码 / 无码的源顺序与字段来源，以及演员资料补全源 */
export const SCRAPE_MULTI_FIELDS = ['sourcePriority', 'fieldSources', 'actorSource'] as const satisfies readonly (keyof ScrapeSettings)[]

/** 重命名页：命名模板与归档方式 */
export const SCRAPE_RENAME_FIELDS = ['folderNameTemplate', 'subfolderPerMovie', 'applyFolderRename', 'deleteSourceFolder'] as const satisfies readonly (keyof ScrapeSettings)[]

/** 数据源页：只放各站点地址 */
export const SCRAPE_SOURCE_FIELDS = ['AVMOO', 'AVSOX', 'JAVDB', 'JAVBUS', 'JAVLIBRARY', 'JAVRATE', 'GGJAV', '7MMTV', 'AIRAVMN', 'JAVMENU'] as const satisfies readonly (keyof ScrapeSettings)[]

/** 封面处理页：人脸裁剪参数 */
export const SCRAPE_COVER_FIELDS = ['enableFaceCrop', 'faceDetectMethod', 'faceConfidence'] as const satisfies readonly (keyof ScrapeSettings)[]

/** 视频编码器偏好：auto 自动挑硬件，其余为具体实现的 ffmpeg 编码器 */
export type VideoEncoderPreference = 'auto' | 'cpu' | 'nvenc' | 'qsv' | 'amf' | 'vaapi' | 'videotoolbox'

/** 影片库：一个库对应一个目录，可自定义增删 */
/** 库列表展示方式：poster 竖版封面 / fanart 横版背景图 */
export type LibraryDisplayMode = 'poster' | 'fanart'

export interface Library {
    id: number
    /** 库名（唯一） */
    name: string
    /** 目录绝对路径 */
    folder: string
    /** 进入该库时的默认展示方式 */
    displayMode: LibraryDisplayMode
    /** 进入该库时的默认排序字段（与列表接口的 sort 枚举一致） */
    defaultSort: string
    /** 默认排序方向 */
    defaultOrder: 'asc' | 'desc'
    /** 排序权重，越小越靠前 */
    sortOrder: number
    createdAt: number
    updatedAt: number
    /** 库内条目数（列表接口附带） */
    itemCount?: number
}

/** 播放设置（存于 SQLite 的 settings 表） */
export interface PlaybackSettings {
    /** 默认开启实时转码；浏览器不支持原画时会无视该开关自动转码 */
    transcodeEnabled: boolean
    /** 画质档位：只管量化（crf/cq）与音频码率，分辨率由 maxHeight 决定 */
    quality: 'high' | 'medium' | 'low'
    /** 转码最大高度：0 = 保持原分辨率；1080 / 720 / 480 按高度上限缩放 */
    maxHeight: number
    /** 编码器：auto 优先硬件，也可以锁定 CPU 或具体硬件实现 */
    encoder: VideoEncoderPreference
}

/** 定时扫描：每天固定时间扫一次库，只做增量 */
export interface AutoScanSettings {
    enabled: boolean
    /** 触发时间，HH:mm（24 小时制） */
    time: string
    /** 要扫描的库；空数组 = 全部库 */
    libraryIds: number[]
}

/** /api/settings 的完整响应 */
/** 全站默认外观：用户可在「个人设置」里覆盖 */
export interface AppearanceSettings {
    theme: 'system' | 'light' | 'dark'
}

/** 站点信息与登录安全 */
export interface SiteSettings {
    /** 系统名称：顶栏、登录页与页面标题都用它 */
    name: string
    /** 登录图形验证码 */
    captchaEnabled: boolean
}

export interface AppSettings {
    scrapeSettings: ScrapeSettings
    playbackSettings: PlaybackSettings
    autoScanSettings: AutoScanSettings
    appearance: AppearanceSettings
    site: SiteSettings
    excludedGenres: string[]
    uncensoredCodePatterns: string[]
    filenameReplaceRules: string[]
}

/**
 * 按字段名挑出子集：设置页保存时只提交自己那组键，读的时候也只取自己那组。
 * 前后端共用，避免两边各写一份过滤逻辑。
 */
export function pickSettings<T extends object, K extends keyof T>(source: T, fields: readonly K[]): Pick<T, K> {
    return Object.fromEntries(fields.map((field) => [field, source[field]])) as Pick<T, K>
}

/** 创建空的配置对象，供设置页 SSR 首屏使用 */
export function createEmptyAppSettings(): AppSettings {
    return {
        scrapeSettings: {
            skipVideosWithNfo: true,
            minVideoSizeMB: 0,
            includeIncompleteImages: true,
            deleteSourceFolder: false,
            enableFaceCrop: false,
            faceDetectMethod: 0,
            faceConfidence: 20,
            folderNameTemplate: '$code $title',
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
        playbackSettings: { transcodeEnabled: false, quality: 'medium', maxHeight: 0, encoder: 'auto' },
        autoScanSettings: { enabled: false, time: '03:30', libraryIds: [] },
        appearance: { theme: 'system' },
        site: { name: '媒体库', captchaEnabled: false },
        excludedGenres: [],
        uncensoredCodePatterns: [],
        filenameReplaceRules: []
    }
}

/** 任务状态（与 taskQueue.ts 中实际写入的值一致） */
export type TaskStatus = 'queued' | 'running' | 'success' | 'failure' | 'cancelled'

/** 任务阶段 */
export type TaskStage = string

/** 进度回调 */
export type ProgressUpdater = (stage: string, progress: number, data?: MovieListItem) => void

/** 持久化任务 */
export interface TaskRecord {
    /** 任务 ID，形如 base36 时间戳 + 随机后缀 */
    id: string
    /** scan = 扫描视频；scrape = 刮削并整理流水线；actor = 批量更新演员资料；integrity = 库完整性核对 */
    type: 'scan' | 'scrape' | 'actor' | 'integrity'
    /** 创建任务时的参数快照（避免执行中配置被修改） */
    params: Record<string, unknown>
    /** 任务状态机：queued → running → success / failure；queued 可转 cancelled */
    status: TaskStatus
    /** 当前阶段文案，由流水线实时上报 */
    stage: TaskStage
    /** 当前阶段进度，0-100 */
    progress: number
    /** 手动重试次数 */
    retryCount: number
    /** 失败原因；成功或排队时为 null */
    error: string | null
    /** 入队时间（毫秒时间戳） */
    createdAt: number
    /** 开始执行时间 */
    startedAt: number | null
    /** 结束时间 */
    finishedAt: number | null
    /** 整理结束后的统计结果；integrity 任务额外带缺失条目与孤儿文件明细 */
    stats?: {
        total: number
        success: number
        failure: number
        missing?: { id: string; code: string; title: string; filePath: string }[]
        orphans?: string[]
    }
    /** 重启后无法恢复，仅在内存生命周期中存在 */
    _executor?: (task: TaskRecord, updateProgress: ProgressUpdater) => Promise<void>
    /** 运行中的任务被请求停止：执行器每个循环检查一次，处理完当前这一位就退出 */
    _cancelRequested?: boolean
}

/** 扫描参数 */
export interface ScanOptions {
    skipVideosWithNfo: boolean
    includeIncompleteImages: boolean
    minVideoSizeMB: number
    uncensoredCodePatterns?: string[]
}

/** 整理参数 */
export interface ScrapeOptions {
    list: string[]
    censoredSource: string
    uncensoredSource: string
    deleteSourceFolder: boolean
    enableFaceCrop: boolean
    faceConfidence: number
    /** 整理落地根目录：目标媒体库的 folder（源即媒体库，不再有单独的扫描文件夹） */
    targetFolder: string
    /** 已有 NFO 也重新抓取资料并覆盖，用于更新元数据 */
    forceRescrape?: boolean
    /** 本次是否按模板重命名并归档；不传则用全局设置的 applyFolderRename */
    applyRename?: boolean
}

/**
 * 数据源采集函数签名。
 * `uncensored` 由调用方按番号类型传入：同一站点有码 / 无码往往走不同路径（如 JAVBUS 的 /uncensored/）。
 */
export type Fetcher = (code: string, siteUrl: string, userAgent: string, uncensored: boolean) => Promise<ScrapeInfo>

/** 可配置地址的数据源键 */
export type SiteKey = 'AVMOO' | 'AVSOX' | 'JAVDB' | 'JAVBUS' | 'JAVLIBRARY' | 'JAVRATE' | 'GGJAV' | '7MMTV' | 'AIRAVMN' | 'JAVMENU'

export const SITE_KEYS: SiteKey[] = ['AVMOO', 'AVSOX', 'JAVDB', 'JAVBUS', 'JAVLIBRARY', 'JAVRATE', 'GGJAV', '7MMTV', 'AIRAVMN', 'JAVMENU']

/** 演员资料补全可选的数据源 */
export type ActorProfileSource = 'JAVRATE' | 'JAVBUS' | 'JAVDB'

export const ACTOR_PROFILE_SOURCES: ActorProfileSource[] = ['JAVRATE', 'JAVBUS', 'JAVDB']

/** 可单独指定来源的字段（其余字段始终按源顺序取第一个非空值） */
export type SourceFieldKey = 'title' | 'plot' | 'actors' | 'genres' | 'releaseDate' | 'runtime' | 'series' | 'director' | 'studio' | 'maker' | 'posterUrl' | 'fanartUrl'

export const SOURCE_FIELD_KEYS: SourceFieldKey[] = [
    'title',
    'plot',
    'actors',
    'genres',
    'releaseDate',
    'runtime',
    'series',
    'director',
    'studio',
    'maker',
    'posterUrl',
    'fanartUrl'
]

/** 多源抓取顺序：有码 / 无码分别配置 */
export interface SourcePriority {
    censored: SiteKey[]
    uncensored: SiteKey[]
}

/**
 * 单个字段的数据源白名单（多选）。
 * 未配置或空数组 = 按源顺序自动从全部数据源取值；
 * 非空数组 = 只从这些源取该字段（用于同时指定多个来源，或排除某个来源）。
 * 兼容旧配置：单个 SiteKey 字符串 / 'auto' 由 normalizeFieldSourceList 转换。
 */
export type FieldSourceMap = Partial<Record<string, SiteKey[]>>

/**
 * 字段来源设置：有码 / 无码分开配置，互不影响。
 * 旧版本的扁平结构（fieldSources 直接是 { title: [...] }）在读入时通过
 * normalizeFieldSources 同时兼容到两组。
 */
export interface FieldSources {
    censored: FieldSourceMap
    uncensored: FieldSourceMap
}

/** 把旧版字符串 / 未知值归一成 SiteKey 数组（去重；'auto' 与空值返回空数组） */
export function normalizeFieldSourceList(value: unknown): SiteKey[] {
    if (value === undefined || value === null || value === 'auto') return []
    if (Array.isArray(value)) {
        const result: SiteKey[] = []
        for (const item of value) {
            if (typeof item === 'string' && SITE_KEYS.includes(item as SiteKey) && !result.includes(item as SiteKey)) result.push(item as SiteKey)
        }
        return result
    }
    if (typeof value === 'string' && SITE_KEYS.includes(value as SiteKey)) return [value as SiteKey]
    return []
}

function normalizeFieldSourceMap(value: unknown): FieldSourceMap {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const result: FieldSourceMap = {}
    for (const [field, raw] of Object.entries(value as Record<string, unknown>)) {
        const list = normalizeFieldSourceList(raw)
        if (list.length) result[field] = list
    }
    return result
}

/** 把任意历史/当前结构归一为 { censored, uncensored }；旧扁平结构会同时迁移到两组 */
export function normalizeFieldSources(value: unknown): FieldSources {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { censored: {}, uncensored: {} }
    const record = value as Record<string, unknown>
    const nested = 'censored' in record || 'uncensored' in record
    if (!nested) {
        const legacy = normalizeFieldSourceMap(record)
        return { censored: { ...legacy }, uncensored: { ...legacy } }
    }
    return {
        censored: normalizeFieldSourceMap(record.censored),
        uncensored: normalizeFieldSourceMap(record.uncensored)
    }
}

/** 数据源注册项 */
export interface DataSourceEntry {
    fetch: Fetcher
    supportsCensored: boolean
    supportsUncensored: boolean
    priority: number
}

/** /api/datasources 返回项 */
export interface DataSourceInfo {
    name: string
    configured: boolean
}

/** 人脸框 */
export interface FaceBox {
    x: number
    y: number
    width: number
    height: number
}

/** SSE 推送消息 */
export interface WsMessage {
    type: string
    data?: MovieListItem | null
}

/** 已鉴权的 WebSocket 客户端 */
/** 服务端单一状态 store */
export interface GlobalAppState {
    /** 任务队列（最多保留 100 条） */
    tasks: TaskRecord[]
    /** 全部影片（跨媒体库；扫描即入库，是否整理过看 organized 字段） */
    movies: MovieListItem[]
    /** 当前工作状态，取值来自 workStatus */
    currentStatus: string
    /** 整理参数 */
    scrapeSettings: ScrapeSettings
    /** 播放设置：转码开关与画质 */
    playbackSettings: PlaybackSettings
    /** 全站默认外观 */
    appearance: AppearanceSettings
    /** 站点名称与登录验证码 */
    site: SiteSettings
    /** 定时扫描设置 */
    autoScanSettings: AutoScanSettings
    /** 过滤规则原文（含 * 通配符） */
    excludedGenres: string[]
    /** 过滤规则：精确匹配 */
    excludedGenresExact: string[]
    /** 过滤规则：模糊匹配（已去掉 *） */
    excludedGenresFuzzy: string[]
    /** 无码番号前缀规则 */
    uncensoredCodePatterns: string[]
    /** 文件名替换规则 */
    filenameReplaceRules: string[]
}

/** 通用 API 响应：业务字段与可选的 error/msg 共存 */
export type ApiResult<T = Record<string, unknown>> = { error?: boolean; msg?: string } & T

/** 结构化异常（catch 变量默认为 unknown，读取前统一走类型守卫） */
export interface ErrorLike {
    message?: string
    msg?: string
    data?: { msg?: string }
    response?: { status?: number; _data?: { msg?: string } }
}
