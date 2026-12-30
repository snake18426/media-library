/** 内置默认配置与过滤规则。 */
export const DEFAULT_SCRAPE_SETTINGS = {
    skipVideosWithNfo: true,
    minVideoSizeMB: 100,
    includeIncompleteImages: true,
    deleteSourceFolder: true,
    enableFaceCrop: true,
    faceDetectMethod: 0,
    faceConfidence: 20,
    folderNameTemplate: '$code $title',
    // 默认按模板归档；关掉则只补资料，不动文件位置
    applyFolderRename: true,
    // 默认每部片一个子目录；关掉则全部平铺在库目录里（文件名带模板名）
    subfolderPerMovie: true,
    // 多源策略：空数组 = 沿用注册表内置顺序；fieldSources 按有码 / 无码分开，空对象 = 全部按顺序自动取值
    sourcePriority: { censored: [] as SiteKey[], uncensored: [] as SiteKey[] },
    fieldSources: { censored: {}, uncensored: {} } as FieldSources,
    // 演员详情页补全资料使用的数据源；可在「多源抓取」页切换
    actorSource: 'JAVRATE' as ActorProfileSource,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    // JavRate 在 Cloudflare 后面：留空就只用 UA，机房 IP 被拦时来这里填浏览器里拿到的 Cookie
    javrateCookie: '',
    // JAVDB 登录态 Cookie：搜索公开，详情页部分情况需要登录；可由设置页账号密码+验证码登录自动填入
    javdbCookie: '',
    // JAVBUS Cookie：站点公开可抓；被 Cloudflare / 年龄验证拦截时填浏览器 Cookie
    javbusCookie: '',
    // JAVLIBRARY Cookie：站点在 Cloudflare 后面，必须带浏览器 cf_clearance 才能拿到页面
    javlibraryCookie: '',
    AVMOO: 'https://avmoo.website/cn',
    AVSOX: 'https://avsox.click/cn',
    JAVDB: 'https://javdb.com',
    JAVBUS: 'https://www.javbus.com',
    JAVLIBRARY: 'https://www.javlibrary.com/cn',
    JAVRATE: 'https://javrate.com',
    GGJAV: 'https://ggjav.com',
    '7MMTV': 'https://7mmtv.sx/zh',
    AIRAVMN: 'https://airavmn.com',
    JAVMENU: 'https://javmenu.com/zh'
}

/** 播放默认值：转码默认关闭，只有原画放不出来时才自动启用 */
export const DEFAULT_PLAYBACK_SETTINGS = {
    transcodeEnabled: false,
    // 0 = 不缩放，保持源分辨率
    maxHeight: 0,
    quality: 'medium' as const,
    encoder: 'auto' as const
}

/** 定时扫描默认值：关闭，默认凌晨 3:30 扫全部库 */
export const DEFAULT_AUTO_SCAN_SETTINGS = {
    enabled: false,
    time: '03:30',
    libraryIds: [] as number[]
}

/** 全站默认外观：跟随系统，用户可在个人设置里覆盖 */
export const DEFAULT_APPEARANCE_SETTINGS = {
    theme: 'system' as const
}

/** 站点默认值：名称与登录验证码 */
export const DEFAULT_SITE_SETTINGS = {
    name: '媒体库',
    captchaEnabled: false
}

export const DEFAULT_EXCLUDED_GENRES = [
    'VR',
    '4K',
    '4小时以上作品',
    '69',
    '10代',
    '1080p',
    '60fps',
    'HDTV',
    'AV OPEN*',
    'AV女优',
    'DVD*',
    'DMM独家',
    'DMM专属',
    'HERO',
    'M女',
    'S级女优',
    'VIP',
    '业馀',
    '美尻',
    '单体作品',
    '推荐作品',
    '店长推荐',
    '独占动画',
    '企划物',
    '故事集',
    '美少女电影',
    '超VIP',
    '企画',
    '女生',
    '类别:',
    '打手枪:',
    '战斗行动',
    '投稿',
    '精选综合',
    '限时降价',
    '按摩棒',
    '女优按摩棒',
    '电动按摩棒',
    'デート',
    'フェチ',
    'フェ地下',
    'ヘルス・ソープ',
    'バック',
    'オモチャ',
    'キス・接吻',
    'バッコン',
    'ゼットン',
    'パンストモノ',
    'チアガール',
    'ビジネススーツ',
    'お爷ちゃん',
    'エマニエル',
    'MGSだけのおまけ映像付き',
    '体验告白',
    '数位马赛克',
    '薄马赛克',
    '高画质',
    '振动',
    '多选提交',
    'フルハイビジョン(FHD)',
    '配信专用',
    '纪录片',
    '无码破解',
    '素人作品',
    '首次',
    '潮吹',
    '痴女',
    '舔阴',
    '问题',
    '人气系列',
    '第一视角',
    '主观视角',
    '第一人称摄影',
    '女优',
    '巨尻',
    '手指插入',
    '流汗',
    '淫乱真实',
    '口交',
    '立即口交',
    '自慰',
    '女优ベスト・総集编'
]

export const DEFAULT_UNCENSORED_RULES = [
    'sky',
    'red',
    'smr',
    'gn-',
    'bd-',
    'mx-',
    'bt-',
    'ct-',
    'cz-',
    'pb-',
    'pt-',
    'fh-',
    'kg-',
    'hey-',
    'trg',
    'trp',
    'tw-',
    'qe-',
    'rhj',
    'xxx-av',
    'sskj',
    'ccdv',
    'sskp',
    'sskx',
    'heyzo',
    'gachi',
    'laf',
    'cwp',
    'cwdv',
    'cwpbd',
    'cw3d2dbd',
    'mcb',
    'mcdv',
    'mcbd',
    'mcb3dbd',
    'lafbd',
    'lldv',
    'roselip',
    's2m',
    's2mbd',
    's3dbd',
    'smd',
    'smbd',
    'sm3d2dbd',
    'mkd',
    'mkbd',
    'mk3d2dbd',
    'jukujo',
    'jpgc',
    'drc',
    'candys',
    'dnk',
    'mtb',
    'fc2',
    'xv',
    'th101',
    'hamesamurai',
    'dsam'
]

export const DEFAULT_FILENAME_RULES = ['[Thz.la]', '[Thz.Cc]', 'dioguitar23.net', 'dioguitar23@', 'Caribbeancom', 'hotavxxx.com', 'hhd800.com', 'dex369.com', '3xplanet', '_full']

// 允许通过界面修改的字段白名单（密钥永远不在此列）
export const EDITABLE_SCRAPE_FIELDS = Object.keys(DEFAULT_SCRAPE_SETTINGS) as (keyof ScrapeSettings)[]
