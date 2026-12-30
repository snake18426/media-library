/**
 * SQLite 基础设施：连接、建表、版本迁移。
 * 用 Node 22 起的 node:sqlite（Bun 也实现了同一接口），
 * 因此 dev 跑 Node、生产跑 Bun、Docker 跑 Bun 都能用，不需要原生编译。
 */
import { DatabaseSync } from 'node:sqlite'
import { backfillItemActors } from './itemActors.ts'
import { backfillItemTags } from './itemTags.ts'
import { toStoredPath } from './pathStore.ts'
import fs from 'fs'
import path from 'path'

/** 运行期数据目录：Docker 下映射到宿主机卷 */
export const dataDir = process.env.NUXT_DATA_DIR || path.join(process.cwd(), 'data')
/** 数据库文件；测试可用 NUXT_DB_PATH 指向临时文件（每次连接时读取，便于测试切换） */
export function getDbFile(): string {
    return process.env.NUXT_DB_PATH || path.join(dataDir, 'library.db')
}
/** 当前 schema 版本；每次加表 / 改列都 +1，并在 migrate 里写增量迁移 */
export const SCHEMA_VERSION = 28

const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS libraries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'mixed',
    folder TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
    bucket TEXT NOT NULL,
    id TEXT NOT NULL,
    library_id INTEGER,
    title TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL DEFAULT '',
    plot TEXT NOT NULL DEFAULT '',
    release_date TEXT NOT NULL DEFAULT '',
    runtime TEXT NOT NULL DEFAULT '',
    series TEXT NOT NULL DEFAULT '',
    director TEXT NOT NULL DEFAULT '',
    studio TEXT NOT NULL DEFAULT '',
    maker TEXT NOT NULL DEFAULT '',
    source_url TEXT NOT NULL DEFAULT '',
    actors TEXT NOT NULL DEFAULT '[]',
    genres TEXT NOT NULL DEFAULT '[]',
    source_folder TEXT NOT NULL DEFAULT '',
    source_file_name TEXT NOT NULL DEFAULT '',
    file_path TEXT NOT NULL DEFAULT '',
    in_subfolder INTEGER NOT NULL DEFAULT 0,
    file_name TEXT NOT NULL DEFAULT '',
    extension TEXT NOT NULL DEFAULT '',
    uncensored INTEGER NOT NULL DEFAULT 0,
    ai_uncensored INTEGER NOT NULL DEFAULT 0,
    chinese_subtitle INTEGER NOT NULL DEFAULT 0,
    multi_part INTEGER NOT NULL DEFAULT 0,
    has_poster INTEGER NOT NULL DEFAULT 0,
    has_fanart INTEGER NOT NULL DEFAULT 0,
    has_images INTEGER NOT NULL DEFAULT 0,
    has_metadata INTEGER NOT NULL DEFAULT 0,
    organized INTEGER NOT NULL DEFAULT 0,
    folder TEXT NOT NULL DEFAULT '',
    file_size INTEGER NOT NULL DEFAULT 0,
    fanart_url TEXT NOT NULL DEFAULT '',
    poster_url TEXT NOT NULL DEFAULT '',
    fingerprint TEXT NOT NULL DEFAULT '',
    added_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (bucket, id)
);

CREATE INDEX IF NOT EXISTS idx_items_library ON items (library_id, bucket);
CREATE INDEX IF NOT EXISTS idx_items_code ON items (code);

CREATE TABLE IF NOT EXISTS item_files (
    bucket TEXT NOT NULL,
    item_id TEXT NOT NULL,
    part_index INTEGER NOT NULL,
    path TEXT NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    mtime INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (bucket, item_id, part_index)
);

CREATE TABLE IF NOT EXISTS play_state (
    item_id TEXT NOT NULL,
    part_index INTEGER NOT NULL,
    position REAL NOT NULL DEFAULT 0,
    duration REAL NOT NULL DEFAULT 0,
    played INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (item_id, part_index)
);
`

/** v2：刮削日志从 JSON 文件搬进数据库，支持按任务 / 级别检索与上限淘汰 */
const SCHEMA_V2 = `
CREATE TABLE IF NOT EXISTS scrape_logs (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL DEFAULT '',
    level TEXT NOT NULL DEFAULT 'info',
    stage TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scrape_logs_task ON scrape_logs (task_id, at);
CREATE INDEX IF NOT EXISTS idx_scrape_logs_at ON scrape_logs (at);
`

/** v3：任务记录从 tasks.json 搬进数据库，参数按 JSON 存，重启后可按 type+params 重建执行器 */
const SCHEMA_V3 = `
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    params TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'queued',
    stage TEXT NOT NULL DEFAULT '',
    progress INTEGER NOT NULL DEFAULT 0,
    retry_count INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    stats TEXT,
    created_at INTEGER NOT NULL,
    started_at INTEGER,
    finished_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_tasks_created ON tasks (created_at);
`

let instance: DatabaseSync | null = null

/* ---------- 增量改表 ---------- */

const hasColumn = (db: DatabaseSync, table: string, column: string): boolean => {
    const rows = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[]
    return rows.some((row) => row.name === column)
}

/** ALTER TABLE ADD COLUMN 不是幂等的，自愈重放前必须先判重 */
const addColumnIfMissing = (db: DatabaseSync, table: string, column: string, ddl: string): void => {
    if (!hasColumn(db, table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`)
}

/** v4：库级默认展示方式（poster 竖版封面 / fanart 横版背景图） */
const ensureLibraryDisplayMode = (db: DatabaseSync): void => {
    addColumnIfMissing(db, 'libraries', 'display_mode', "display_mode TEXT NOT NULL DEFAULT 'poster'")
}

/** v5：库级默认排序（进库时按这套字段排序） */
const ensureLibrarySort = (db: DatabaseSync): void => {
    addColumnIfMissing(db, 'libraries', 'default_sort', "default_sort TEXT NOT NULL DEFAULT 'code'")
    addColumnIfMissing(db, 'libraries', 'default_order', "default_order TEXT NOT NULL DEFAULT 'desc'")
}

/**
 * v6：三件事一起做
 * 1) item_ids：给每条影片分配数据库自增的 uid，对外 URL 用它（短码截 MD5 仍有碰撞风险，自增是零碰撞）
 * 2) items.favorite：收藏标记。写入时不覆盖（见 items.ts），避免重新扫描把收藏清掉
 * 3) items.width / height：分辨率，由探测任务用 ffprobe 回填，统计页据此分档
 */
const SCHEMA_V6 = `
CREATE TABLE IF NOT EXISTS item_ids (
    uid INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE
);
`

/** v7：片单。收藏是「喜欢」，片单是自定义分组（一个影片可在多个片单里） */
const SCHEMA_V7 = `
CREATE TABLE IF NOT EXISTS collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS collection_items (
    collection_id INTEGER NOT NULL,
    item_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (collection_id, item_id)
);
`

/**
 * v8：把「播放进度」和「片单成员」里的 md5 主键换成自增 uid。
 * 只转换确实是 32 位哈希、且能在 items 里找到对应 uid 的行，重复执行也安全。
 */
const SCHEMA_V8 = `
UPDATE play_state
SET item_id = CAST((SELECT uid FROM items WHERE items.id = play_state.item_id) AS TEXT)
WHERE length(item_id) = 32 AND item_id IN (SELECT id FROM items);

UPDATE collection_items
SET item_id = CAST((SELECT uid FROM items WHERE items.id = collection_items.item_id) AS TEXT)
WHERE length(item_id) = 32 AND item_id IN (SELECT id FROM items);
`

/**
 * v9：演员档案。影片里的演员仍是名字数组，这张表负责「主名 → 别名 / 头像 / 资料」，
 * 统计与筛选时按别名归并到主名。
 */
const SCHEMA_V9 = `
CREATE TABLE IF NOT EXISTS actors (
    name TEXT PRIMARY KEY,
    aliases TEXT NOT NULL DEFAULT '[]',
    avatar TEXT,
    birthday TEXT,
    height INTEGER,
    cup TEXT,
    bust INTEGER,
    waist INTEGER,
    hips INTEGER,
    birthplace TEXT,
    hobby TEXT,
    debut TEXT,
    note TEXT,
    updated_at INTEGER NOT NULL DEFAULT 0
);
`

/**
 * v10：彻底去掉 md5。
 * items.id 原本是 md5(file_path)，现在改成 uid 的字符串形式（表结构不变，主键仍是 (bucket, id)）；
 * item_ids 这张「md5 → uid」对照表随之删除，uid 由 file_path 直接查找。
 */
const SCHEMA_V10 = `
UPDATE items SET id = CAST(uid AS TEXT) WHERE uid IS NOT NULL AND id <> CAST(uid AS TEXT);
DROP TABLE IF EXISTS item_ids;
CREATE INDEX IF NOT EXISTS idx_items_path ON items(file_path);
`

/**
 * v11：演员改用自增 id 做路由键。
 * 名字可能同名/改名，作为 URL 不可靠；actors 表重建一次，name 保留 UNIQUE 供查找。
 */
const SCHEMA_V11 = `
CREATE TABLE IF NOT EXISTS actors_v11 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    aliases TEXT NOT NULL DEFAULT '[]',
    avatar TEXT,
    birthday TEXT,
    height INTEGER,
    cup TEXT,
    bust INTEGER,
    waist INTEGER,
    hips INTEGER,
    birthplace TEXT,
    hobby TEXT,
    debut TEXT,
    note TEXT,
    updated_at INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO actors_v11 (name, aliases, avatar, birthday, height, cup, bust, waist, hips, birthplace, hobby, debut, note, updated_at)
SELECT name, aliases, avatar, birthday, height, cup, bust, waist, hips, birthplace, hobby, debut, note, updated_at FROM actors;
DROP TABLE IF EXISTS actors;
ALTER TABLE actors_v11 RENAME TO actors;
`

const ensureItemUid = (db: DatabaseSync): void => {
    addColumnIfMissing(db, 'items', 'uid', 'uid INTEGER NOT NULL DEFAULT 0')
    addColumnIfMissing(db, 'items', 'favorite', 'favorite INTEGER NOT NULL DEFAULT 0')
    addColumnIfMissing(db, 'items', 'width', 'width INTEGER NOT NULL DEFAULT 0')
    addColumnIfMissing(db, 'items', 'height', 'height INTEGER NOT NULL DEFAULT 0')

    // 索引必须建在补列之后：先建索引会报 no such column，整个迁移事务随之回滚
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_uid ON items (uid)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_favorite ON items (favorite)')

    /*
     * 回填：老库里的条目按入库时间顺序领号。
     * v10 之后 item_ids 这张对照表已经删除，这里要能兼容两种库
     * （旧库补号 → 迁移改写 id；新库只需要把 NULL 的 uid 补齐）。
     */
    const hasIdMap = Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'item_ids'").get())
    if (hasIdMap) {
        db.exec('INSERT OR IGNORE INTO item_ids (id) SELECT id FROM items GROUP BY id ORDER BY MIN(added_at)')
        db.exec('UPDATE items SET uid = (SELECT uid FROM item_ids WHERE item_ids.id = items.id) WHERE uid = 0')
    } else {
        // 已经没有对照表：按 rowid 顺序补号，然后让 id 与 uid 对齐
        db.exec('UPDATE items SET uid = rowid WHERE uid IS NULL OR uid = 0')
        db.exec('UPDATE items SET id = CAST(uid AS TEXT) WHERE id <> CAST(uid AS TEXT)')
    }
}

/**
 * v12：媒体文件子表。
 * 一部影片可能有多集（cd1..cd5），每集的容器 / 编码 / 分辨率都可能不同，
 * 单一 items.width 装不下，所以把探测结果按「分集」存进 item_files。
 * 播放与详情页都读这张表，不再每次现场跑 ffprobe。
 */
const SCHEMA_V12 = `
CREATE TABLE IF NOT EXISTS item_files (
    bucket TEXT NOT NULL,
    item_id TEXT NOT NULL,
    part_index INTEGER NOT NULL,
    path TEXT NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    mtime INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (bucket, item_id, part_index)
);

CREATE INDEX IF NOT EXISTS idx_item_files_item ON item_files (item_id);
`

/** v12 的增量列：老库的 item_files 只有路径与大小，编码信息靠 ALTER 补 */
const ensureItemFiles = (db: DatabaseSync): void => {
    addColumnIfMissing(db, 'item_files', 'label', "label TEXT NOT NULL DEFAULT ''")
    addColumnIfMissing(db, 'item_files', 'duration', 'duration REAL NOT NULL DEFAULT 0')
    addColumnIfMissing(db, 'item_files', 'width', 'width INTEGER NOT NULL DEFAULT 0')
    addColumnIfMissing(db, 'item_files', 'height', 'height INTEGER NOT NULL DEFAULT 0')
    addColumnIfMissing(db, 'item_files', 'bitrate', 'bitrate INTEGER NOT NULL DEFAULT 0')
    addColumnIfMissing(db, 'item_files', 'container', "container TEXT NOT NULL DEFAULT ''")
    addColumnIfMissing(db, 'item_files', 'video_codec', "video_codec TEXT NOT NULL DEFAULT ''")
    addColumnIfMissing(db, 'item_files', 'audio_codec', "audio_codec TEXT NOT NULL DEFAULT ''")
    addColumnIfMissing(db, 'item_files', 'has_audio', 'has_audio INTEGER NOT NULL DEFAULT 0')
    addColumnIfMissing(db, 'item_files', 'audio_tracks', "audio_tracks TEXT NOT NULL DEFAULT '[]'")
    addColumnIfMissing(db, 'item_files', 'subtitle_tracks', "subtitle_tracks TEXT NOT NULL DEFAULT '[]'")
    addColumnIfMissing(db, 'item_files', 'probed_at', 'probed_at INTEGER NOT NULL DEFAULT 0')
    // 指纹记在 items 上：探测任务据此判断「这条要不要重跑」，避免每轮都 stat 一遍
    addColumnIfMissing(db, 'items', 'files_signature', "files_signature TEXT NOT NULL DEFAULT ''")
}

/**
 * v13：演员资料补三列。
 * JavRate 的演员页除了生日身高三围，还有星座、特征（一串标签）和一段简介，
 * 原来只有 note 一个自由文本，放不下也搜不了，所以单开三列。
 * feature 存 JSON 数组，和 genres / aliases 一个套路。
 */
const ensureActorExtra = (db: DatabaseSync): void => {
    addColumnIfMissing(db, 'actors', 'zodiac', 'zodiac TEXT')
    addColumnIfMissing(db, 'actors', 'feature', "feature TEXT NOT NULL DEFAULT '[]'")
    addColumnIfMissing(db, 'actors', 'bio', 'bio TEXT')
    // v16：人工确认「和同名的那位不是同一个人」，自动合并永远跳过这条档案
    // 列名用 is_distinct：distinct 是 SQL 关键字，不加引号会直接语法错误
    addColumnIfMissing(db, 'actors', 'is_distinct', 'is_distinct INTEGER NOT NULL DEFAULT 0')
}

/** v27：演员收藏标记（和影片 favorite 同级的简单星标，不进自定义片单） */
const ensureActorFavorite = (db: DatabaseSync): void => {
    addColumnIfMissing(db, 'actors', 'favorite', 'favorite INTEGER NOT NULL DEFAULT 0')
    db.exec('CREATE INDEX IF NOT EXISTS idx_actors_favorite ON actors (favorite)')
}

/**
 * v14：演员允许同名 + 影片-演员关联表。
 *
 * 1) actors.name 原来带 UNIQUE，遇到两位同名演员就没法共存，所以整表重建去掉约束
 *    （SQLite 不能直接 DROP 约束），并补一个普通索引供按名查找。
 * 2) item_actors(item_id, actor_id) 这张多对多表把「谁演了什么」变成关系数据：
 *    演员页查作品、演员列表统计都走索引，不用再全量扫 items.actors。
 *    items.actors（名字 JSON）保留 —— 它是 NFO 契约里的事实来源，写入时两者一起维护。
 */
const SCHEMA_V14 = `
CREATE TABLE IF NOT EXISTS actors_v14 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    aliases TEXT NOT NULL DEFAULT '[]',
    avatar TEXT,
    birthday TEXT,
    height INTEGER,
    cup TEXT,
    bust INTEGER,
    waist INTEGER,
    hips INTEGER,
    birthplace TEXT,
    hobby TEXT,
    debut TEXT,
    note TEXT,
    updated_at INTEGER NOT NULL DEFAULT 0,
    zodiac TEXT,
    feature TEXT NOT NULL DEFAULT '[]',
    bio TEXT
);

INSERT INTO actors_v14 (id, name, aliases, avatar, birthday, height, cup, bust, waist, hips, birthplace, hobby, debut, note, updated_at, zodiac, feature, bio)
SELECT id, name, aliases, avatar, birthday, height, cup, bust, waist, hips, birthplace, hobby, debut, note, updated_at, zodiac, feature, bio FROM actors;

DROP TABLE actors;
ALTER TABLE actors_v14 RENAME TO actors;

CREATE INDEX IF NOT EXISTS idx_actors_name ON actors (name);

CREATE TABLE IF NOT EXISTS item_actors (
    item_id TEXT NOT NULL,
    actor_id INTEGER NOT NULL,
    PRIMARY KEY (item_id, actor_id)
);

CREATE INDEX IF NOT EXISTS idx_item_actors_actor ON item_actors (actor_id);
`

/**
 * v15：人工「钉住」的关联。
 *
 * 扫描时名字只能按「同名里挑资料最全的」来解析，遇到同名不同人就会连错。
 * 人工纠正过的那一条记在这里：同步时同一个 (影片, 名字) 优先用钉住的 actor_id，
 * 这样重新扫描、重新同步都不会把人连回去。
 */
const SCHEMA_V15 = `
CREATE TABLE IF NOT EXISTS item_actor_pins (
    item_id TEXT NOT NULL,
    actor_key TEXT NOT NULL,
    actor_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (item_id, actor_key)
);
CREATE INDEX IF NOT EXISTS idx_item_actor_pins_actor ON item_actor_pins (actor_id);
`

/**
 * v17：标签也做成表。
 *
 * 标签现在只存在 items.genres 这个 JSON 数组里，想「列出全部标签、点一下筛片」只能全表扫。
 * tags + item_tags 把它变成关系数据：标签页读 tags.item_count，筛选走 item_tags 索引。
 * items.genres 保留为扫描/刮削的原始字段（NFO 里 <genre> 的来源），写入时同步到这两张表。
 */
const SCHEMA_V17 = `
CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'genre',
    item_count INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_name_kind ON tags (name, kind);

CREATE TABLE IF NOT EXISTS item_tags (
    item_id TEXT NOT NULL,
    tag_id INTEGER NOT NULL,
    PRIMARY KEY (item_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_item_tags_tag ON item_tags (tag_id);
`

/**
 * v18：关联行带上「署名」。
 *
 * 一部片里她可能写作「森沢かな」，主档叫「森泽佳奈」——归属靠 actor_id，
 * 但**显示和写回 NFO 都要用当时那个写法**，所以署名存在关联行上。
 * 这一步做完，items.actors 就只剩「扫描暂存」一个用途了。
 */
const SCHEMA_V18 = `
ALTER TABLE item_actors ADD COLUMN credit_name TEXT;
`

/**
 * v19：关联行记顺序。
 * 演员在 NFO 里的先后是有意义的（Jellyfin 的演员列表顺序），
 * item_actors 是无序表，得自己记一列 ord。
 */
const SCHEMA_V19 = `
ALTER TABLE item_actors ADD COLUMN ord INTEGER NOT NULL DEFAULT 0;
`

/** v20：影片评分（javrate 的 movie-score-badge），形如 "9.2"；没评分的源留空 */
const ensureItemScore = (db: DatabaseSync): void => {
    addColumnIfMissing(db, 'items', 'score', "score TEXT NOT NULL DEFAULT ''")
}

const ensureItemActorsCredit = (db: DatabaseSync): void => {
    if (!hasColumn(db, 'item_actors', 'credit_name')) db.exec(SCHEMA_V18)
    if (!hasColumn(db, 'item_actors', 'ord')) db.exec(SCHEMA_V19)
}

/**
 * v20：清掉两处遗留。
 *
 * 1) items.actors：v19 起已改成派生字段（从 item_actors 的署名还原），这一列只读不写，删掉。
 * 2) item_actor_pins：拆出改成「换名 + 改 items.actors」之后就没有写入方了，留着是死代码，
 *    也容易让人以为还有第二条改关联的路。
 * DROP COLUMN 需要 SQLite 3.35+；老版本上失败就跳过，不影响其他功能。
 */
const SCHEMA_V20_DROP_PINS = 'DROP TABLE IF EXISTS item_actor_pins;'

const dropItemActorsColumn = (db: DatabaseSync): void => {
    if (!hasColumn(db, 'items', 'actors')) return
    try {
        db.exec('ALTER TABLE items DROP COLUMN actors;')
    } catch (err) {
        console.warn(`[db] items.actors 删除失败（SQLite 版本较老？）：${err instanceof Error ? err.message : err}`)
    }
}

/**
 * v21：桶归位。
 *
 * 以前「库类型」会强制整个库落进某个桶（有码库/无码库），于是出现「桶说无码、片自己判有码」的 756 条。
 * 现在库类型不参与判断了，桶就应该是片的属性本身：把对不上的行按 uncensored 归位一次。
 */
const reclassifyBuckets = (db: DatabaseSync): void => {
    const result = db
        .prepare(
            `UPDATE items SET bucket = CASE WHEN uncensored = 1 THEN 'uncensored' ELSE 'censored' END
             WHERE bucket IN ('censored', 'uncensored')
               AND ((uncensored = 1 AND bucket <> 'uncensored') OR (uncensored = 0 AND bucket <> 'censored'))
               AND NOT EXISTS (
                   SELECT 1 FROM items other
                   WHERE other.id = items.id AND other.bucket = CASE WHEN items.uncensored = 1 THEN 'uncensored' ELSE 'censored' END
               )`
        )
        .run()
    if (result.changes) console.log(`[db] 桶归位：${result.changes} 条按片自身属性重新归档`)
}

/**
 * v22：把「桶」从表结构里去掉。
 *
 * 媒体库已经是通用的（里面可以有码无码混放），桶只剩「待整理 / 已入库」这一层意思，
 * 所以 items 的 bucket 换成 status，主键从 (bucket, id) 收敛到 (id)。
 * SQLite 改不了主键，只能重建表：先按现有列建新表、带 status 拷数据、重建索引。
 */
const rebuildItemsWithoutBucket = (db: DatabaseSync): void => {
    if (!hasColumn(db, 'items', 'bucket')) return
    const columns = (db.prepare('PRAGMA table_info(items)').all() as unknown as { name: string; type: string; notnull: number; dflt_value: string | null }[]).filter(
        (col) => col.name !== 'bucket'
    )
    const defs = columns.map((col) => {
        const parts = [col.name, col.type || 'TEXT']
        if (col.notnull) parts.push('NOT NULL')
        if (col.dflt_value !== null) parts.push(`DEFAULT ${col.dflt_value}`)
        return parts.join(' ')
    })
    // 索引定义先留住：DROP TABLE 会把它们一起删掉
    const indexes = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'items' AND sql IS NOT NULL").all() as unknown as { sql: string }[]).map(
        (row) => row.sql
    )

    const names = columns.map((col) => col.name)
    db.exec(`CREATE TABLE items_v22 (${defs.join(', ')}, status TEXT NOT NULL DEFAULT 'imported', PRIMARY KEY (id))`)
    // 旧数据：pending 之外都算已入库。同 id 跨桶时让「已入库」覆盖「待整理」
    db.exec(`INSERT OR REPLACE INTO items_v22 (${names.join(', ')}, status)
             SELECT ${names.join(', ')},
                    CASE WHEN items.bucket = 'pending' THEN 'pending' ELSE 'imported' END
             FROM items
             ORDER BY CASE WHEN items.bucket = 'pending' THEN 0 ELSE 1 END`)
    db.exec('DROP TABLE items')
    db.exec('ALTER TABLE items_v22 RENAME TO items')
    // 索引原样重建，但把 bucket 换成 status（idx_items_library 是 (library_id, bucket)）
    for (const sql of indexes) db.exec(sql.replace(/\bbucket\b/g, 'status'))
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_status ON items (status)')
}

/**
 * v25：清理 item_files 里「同一个文件被大小写差异算成两集」的重复行。
 *
 * Windows / macOS 不区分大小写，`fc2-2575268.mp4` 与 `FC2-2575268.mp4` 是同一个文件。
 * 老版本按原样字符串去重，于是详情页显示 2 个文件、实际只有 1 个视频。
 * 做法：按 LOWER(path) 去重（保留 part_index 最小的那行），再按原顺序把每部片重新编号成 0..n-1。
 */
const dedupeItemFilesByPathCase = (db: DatabaseSync): void => {
    interface FileRow {
        item_id: string
        part_index: number
        path: string
        size: number
        mtime: number
        label: string
        duration: number
        width: number
        height: number
        bitrate: number
        container: string
        video_codec: string
        audio_codec: string
        has_audio: number
        audio_tracks: string
        subtitle_tracks: string
        probed_at: number
    }
    const rows = db.prepare('SELECT * FROM item_files ORDER BY item_id, part_index').all() as unknown as FileRow[]
    if (!rows.length) return

    const perItem = new Map<string, FileRow[]>()
    const seen = new Set<string>()
    for (const row of rows) {
        const key = `${row.item_id}\u0000${String(row.path || '').toLowerCase()}`
        if (seen.has(key)) continue
        seen.add(key)
        const list = perItem.get(row.item_id) || []
        list.push(row)
        perItem.set(row.item_id, list)
    }
    const kept = [...perItem.values()].reduce((sum, list) => sum + list.length, 0)
    if (kept === rows.length) return

    db.exec('DELETE FROM item_files')
    const insert = db.prepare(
        `INSERT INTO item_files (item_id, part_index, path, size, mtime, label, duration, width, height, bitrate, container, video_codec, audio_codec, has_audio, audio_tracks, subtitle_tracks, probed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const [itemId, list] of perItem) {
        list.forEach((row, index) => {
            insert.run(
                itemId,
                index,
                row.path,
                row.size,
                row.mtime,
                row.label,
                row.duration,
                row.width,
                row.height,
                row.bitrate,
                row.container,
                row.video_codec,
                row.audio_codec,
                row.has_audio,
                row.audio_tracks,
                row.subtitle_tracks,
                row.probed_at
            )
        })
    }
    console.log(`[db] item_files 去重：${rows.length} → ${kept} 行（同路径仅大小写不同）`)
}

/**
 * v24：删掉 items.status。
 *
 * 扫描即入库，条目不再有「待入库 / 已入库」两态，是否整理过由 organized 字段表达。
 * 状态列留着只会成为恒为 imported 的死字段。
 */
const dropItemStatusColumn = (db: DatabaseSync): void => {
    if (!hasColumn(db, 'items', 'status')) return
    const columns = (db.prepare('PRAGMA table_info(items)').all() as unknown as { name: string; type: string; notnull: number; dflt_value: string | null }[]).filter(
        (col) => col.name !== 'status'
    )
    const defs = columns.map((col) => {
        const parts = [col.name, col.type || 'TEXT']
        if (col.notnull) parts.push('NOT NULL')
        if (col.dflt_value !== null) parts.push(`DEFAULT ${col.dflt_value}`)
        return parts.join(' ')
    })
    const names = columns.map((col) => col.name)
    /*
     * 带 status 的索引（v22 把 idx_items_library 的 bucket 改成了 status）不能直接丢，
     * 把这一列从索引里摘掉重建，否则 (library_id) 的索引就没了。
     */
    const indexes = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'items' AND sql IS NOT NULL").all() as unknown as { sql: string }[])
        .map((row) => row.sql.replace(/\s*,\s*status\b/g, '').replace(/\bstatus\s*,\s*/g, '').replace(/\(\s*status\s*\)/g, ''))
        // 只保留仍然有列名的索引：去掉 status 后可能只剩「ON items」，那是无效 SQL
        .filter((sql) => /ON\s+items\s*\(\s*\w/.test(sql))
    db.exec(`CREATE TABLE items_v24 (${defs.join(', ')}, PRIMARY KEY (id))`)
    db.exec(`INSERT OR REPLACE INTO items_v24 (${names.join(', ')}) SELECT ${names.join(', ')} FROM items`)
    db.exec('DROP TABLE items')
    db.exec('ALTER TABLE items_v24 RENAME TO items')
    for (const sql of indexes) db.exec(sql)
}

/**
 * v23：把「库类型」与 item_files 里的 bucket 列一起删掉。
 * 两张表的列都不再读写，留着只会让人以为还有第二套分类。
 * item_files 的主键含 bucket，只能重建；数据量小，直接拷贝。
 */
const dropLegacyKindColumns = (db: DatabaseSync): void => {
    if (hasColumn(db, 'libraries', 'kind')) db.exec('ALTER TABLE libraries DROP COLUMN kind')
    if (!hasColumn(db, 'item_files', 'bucket')) return
    const columns = (db.prepare('PRAGMA table_info(item_files)').all() as unknown as { name: string; type: string; notnull: number; dflt_value: string | null }[]).filter(
        (col) => col.name !== 'bucket'
    )
    const defs = columns.map((col) => {
        const parts = [col.name, col.type || 'TEXT']
        if (col.notnull) parts.push('NOT NULL')
        if (col.dflt_value !== null) parts.push(`DEFAULT ${col.dflt_value}`)
        return parts.join(' ')
    })
    const names = columns.map((col) => col.name)
    const indexes = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'item_files' AND sql IS NOT NULL").all() as unknown as { sql: string }[]).map(
        (row) => row.sql
    )
    db.exec(`CREATE TABLE item_files_v23 (${defs.join(', ')}, PRIMARY KEY (item_id, part_index))`)
    db.exec(`INSERT INTO item_files_v23 (${names.join(', ')}) SELECT ${names.join(', ')} FROM item_files`)
    db.exec('DROP TABLE item_files')
    db.exec('ALTER TABLE item_files_v23 RENAME TO item_files')
    for (const sql of indexes) db.exec(sql)
}

/** v26：列表查询下沉 SQL 后补的复合索引，避免按库 / 收藏 / 整理状态翻页时全表扫 */
const ensureListIndexes = (db: DatabaseSync): void => {
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_library_added ON items (library_id, added_at)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_favorite_added ON items (favorite, added_at)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_organized_added ON items (organized, added_at)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_release_date ON items (release_date)')
    // v28：uid 分配按 (library_id, 相对 file_path) 查找
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_library_path ON items (library_id, file_path)')
}

/**
 * v28：条目路径改为相对所属库根目录保存，同时 library_id 收紧为 NOT NULL。
 * 1) 清掉没有归属库的条目及其关联数据（旧版本删库时只把 library_id 置空）；
 * 2) items 的三个路径列与 item_files.path 转成相对路径；
 * 3) 重建 items 表给 library_id 加上 NOT NULL（SQLite 只能重建表改约束）。
 */
const migrateItemPathStorage = (db: DatabaseSync): void => {
    db.exec('DELETE FROM items WHERE library_id IS NULL OR library_id NOT IN (SELECT id FROM libraries)')
    for (const table of ['item_files', 'item_actors', 'item_tags', 'play_state', 'collection_items']) {
        db.exec(`DELETE FROM ${table} WHERE item_id NOT IN (SELECT id FROM items)`)
    }
    db.exec('UPDATE tags SET item_count = (SELECT COUNT(*) FROM item_tags WHERE item_tags.tag_id = tags.id)')

    const folders = new Map<number, string>()
    for (const row of db.prepare('SELECT id, folder FROM libraries').all() as unknown as { id: number; folder: string }[]) {
        folders.set(Number(row.id), row.folder)
    }

    const itemRows = db
        .prepare('SELECT id, library_id, source_folder, file_path, folder FROM items')
        .all() as unknown as { id: string; library_id: number; source_folder: string; file_path: string; folder: string }[]
    const updateItem = db.prepare('UPDATE items SET source_folder = ?, file_path = ?, folder = ? WHERE id = ?')
    for (const row of itemRows) {
        const root = folders.get(Number(row.library_id)) || ''
        updateItem.run(toStoredPath(row.source_folder, root), toStoredPath(row.file_path, root), toStoredPath(row.folder, root), row.id)
    }

    const fileRows = db
        .prepare('SELECT f.item_id, f.part_index, f.path, i.library_id FROM item_files f JOIN items i ON i.id = f.item_id')
        .all() as unknown as { item_id: string; part_index: number; path: string; library_id: number }[]
    const updateFile = db.prepare('UPDATE item_files SET path = ? WHERE item_id = ? AND part_index = ?')
    for (const row of fileRows) {
        const root = folders.get(Number(row.library_id)) || ''
        updateFile.run(toStoredPath(row.path, root), row.item_id, row.part_index)
    }

    const columns = db.prepare('PRAGMA table_info(items)').all() as unknown as { name: string; type: string; notnull: number; dflt_value: string | null }[]
    const libraryColumn = columns.find((col) => col.name === 'library_id')
    if (libraryColumn?.notnull === 1) {
        db.exec('CREATE INDEX IF NOT EXISTS idx_items_library_path ON items (library_id, file_path)')
        return
    }
    const defs = columns.map((col) => {
        const parts = [col.name, col.type || 'TEXT']
        if (col.notnull || col.name === 'library_id') parts.push('NOT NULL')
        if (col.dflt_value !== null && col.name !== 'library_id') parts.push(`DEFAULT ${col.dflt_value}`)
        return parts.join(' ')
    })
    const names = columns.map((col) => col.name)
    const indexes = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'items' AND sql IS NOT NULL").all() as unknown as { sql: string }[]).map(
        (row) => row.sql
    )
    db.exec(`CREATE TABLE items_v28 (${defs.join(', ')}, PRIMARY KEY (id))`)
    db.exec(`INSERT INTO items_v28 (${names.join(', ')}) SELECT ${names.join(', ')} FROM items`)
    db.exec('DROP TABLE items')
    db.exec('ALTER TABLE items_v28 RENAME TO items')
    for (const sql of indexes) db.exec(sql)
    db.exec('CREATE INDEX IF NOT EXISTS idx_items_library_path ON items (library_id, file_path)')
}

/** 关联表的幂等部分：自愈时只重建「缺了才补」的 DDL，不碰 actors */
const ensureItemActors = (db: DatabaseSync): void => {
    db.exec(`CREATE TABLE IF NOT EXISTS item_actors (
        item_id TEXT NOT NULL,
        actor_id INTEGER NOT NULL,
        PRIMARY KEY (item_id, actor_id)
    )`)
    db.exec('CREATE INDEX IF NOT EXISTS idx_item_actors_actor ON item_actors (actor_id)')
    ensureItemActorsCredit(db)
    db.exec(SCHEMA_V20_DROP_PINS)
    // 标签表同样是幂等 DDL，自愈时一并补上
    db.exec(SCHEMA_V17)
}

const readMeta = (db: DatabaseSync, key: string): string | null => {
    const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
    return row?.value ?? null
}

const writeMeta = (db: DatabaseSync, key: string, value: string): void => {
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}

/** 同步事务；失败回滚。node:sqlite 没有 better-sqlite3 那样的 transaction() 包装，自己写一个。 */
export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
    db.exec('BEGIN')
    try {
        const result = fn()
        db.exec('COMMIT')
        return result
    } catch (err) {
        try {
            db.exec('ROLLBACK')
        } catch {
            // 回滚失败时保留原始异常
        }
        throw err
    }
}

/** 建表 + 版本迁移；幂等，多次调用只跑一次 */
function migrate(db: DatabaseSync): void {
    db.exec('PRAGMA journal_mode = WAL')
    db.exec('PRAGMA foreign_keys = ON')
    db.exec('PRAGMA busy_timeout = 5000')

    // meta 表要在读版本之前就存在，否则空库直接报 no such table
    db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')

    const current = Number(readMeta(db, 'schema_version') || 0)
    if (current < SCHEMA_VERSION) {
        // 建表与写版本号放同一事务：中途崩溃不会留下「版本已升级但表没建」的残局
        withTransaction(db, () => {
            if (current < 1) db.exec(SCHEMA_V1)
            if (current < 2) db.exec(SCHEMA_V2)
            if (current < 3) db.exec(SCHEMA_V3)
            if (current < 4) ensureLibraryDisplayMode(db)
            if (current < 5) ensureLibrarySort(db)
            /*
             * v22 的「去桶」重建要放在最早：v14 的标签回填、v18 的演员回填都会查 items.status，
             * 表结构不先换成 status 的话，空库迁移到一半就会报 no such column。
             * 重建只按现有列拷数据，后面各版本的 ALTER 照常加字段。
             */
            if (current < 23) {
                dropLegacyKindColumns(db)
            }
            if (current < 24) {
                dropItemStatusColumn(db)
            }
            if (current < 25) {
                dedupeItemFilesByPathCase(db)
            }
            if (current < 22) {
                rebuildItemsWithoutBucket(db)
            }
            if (current < 6) {
                db.exec(SCHEMA_V6)
                ensureItemUid(db)
            }
            // v26 复合索引：必须等 favorite / organized 等列由 v6 补好之后再建
            if (current < 26) {
                ensureListIndexes(db)
            }
            if (current < 7) db.exec(SCHEMA_V7)
            if (current < 8) db.exec(SCHEMA_V8)
            if (current < 9) db.exec(SCHEMA_V9)
            if (current < 10) db.exec(SCHEMA_V10)
            if (current < 11) db.exec(SCHEMA_V11)
            if (current < 12) {
                db.exec(SCHEMA_V12)
                ensureItemFiles(db)
            }
            if (current < 13) ensureActorExtra(db)
            if (current < 14) {
                db.exec(SCHEMA_V14)
                backfillItemActors(db)
            }
            // v27 演员收藏列：必须排在 actors 表由 v14 建成之后，否则 ALTER 找不到表
            if (current < 27) ensureActorFavorite(db)
            if (current < 15) db.exec(SCHEMA_V15)
            if (current < 17) {
                db.exec(SCHEMA_V17)
                backfillItemTags(db)
            }
            if (current < 18) {
                ensureItemActorsCredit(db)
                backfillItemActors(db)
            }
            if (current < 19) {
                ensureItemActorsCredit(db)
                backfillItemActors(db)
            }
            if (current < 20) {
                db.exec(SCHEMA_V20_DROP_PINS)
                dropItemActorsColumn(db)
            }
            if (current < 21 && hasColumn(db, 'items', 'bucket')) {
                reclassifyBuckets(db)
            }
            if (current < 20) ensureItemScore(db)
            if (current < 28) migrateItemPathStorage(db)
            writeMeta(db, 'schema_version', String(SCHEMA_VERSION))
        })
        console.log(`[db] schema 迁移完成：${current} → ${SCHEMA_VERSION}`)
    }

    // 自愈：所有建表 / 建索引语句都是 IF NOT EXISTS，每次启动重放一遍。
    // 万一历史迁移只写了版本号没建成表（老进程、异常中断），这里能补回来。
    db.exec(SCHEMA_V1)
    db.exec(SCHEMA_V2)
    db.exec(SCHEMA_V3)
    db.exec(SCHEMA_V6)
    db.exec(SCHEMA_V7)
    db.exec(SCHEMA_V8)
    db.exec(SCHEMA_V9)
    db.exec(SCHEMA_V10)
    // V11 是「整表重建」的迁移：只能跑一次，重放会 DROP 掉演员表并且吞掉同名行，绝不能进自愈
    db.exec(SCHEMA_V12)
    ensureItemFiles(db)
    ensureItemActors(db)
    // v20 的删列放在自愈里再试一次：迁移那次可能因为锁/版本问题没成功，
    // 而版本号已经写成 20，不会重放迁移 —— 不补这一步，列会一直留着
    dropItemActorsColumn(db)
    // 迁移中途崩溃可能留下 actors_v11 残留，actor 表已存在时直接清掉
    db.exec('DROP TABLE IF EXISTS actors_v11')
    ensureActorExtra(db)
    ensureActorFavorite(db)
    ensureLibraryDisplayMode(db)
    ensureLibrarySort(db)
    ensureItemUid(db)
    ensureItemScore(db)
    ensureListIndexes(db)
}

/** 所有媒体库 id → 根目录，用于把条目里的相对路径还原成绝对路径 */
export function getLibraryFolderMap(db: DatabaseSync = getDb()): Map<number, string> {
    const rows = db.prepare('SELECT id, folder FROM libraries').all() as unknown as { id: number; folder: string }[]
    return new Map(rows.map((row) => [Number(row.id), row.folder]))
}

/** 取单个媒体库根目录；库不存在返回 null */
export function getLibraryFolderById(libraryId: number, db: DatabaseSync = getDb()): string | null {
    const row = db.prepare('SELECT folder FROM libraries WHERE id = ?').get(libraryId) as { folder: string } | undefined
    return row ? row.folder : null
}

/** 获取数据库连接（首次调用时建目录、建表） */
export function getDb(): DatabaseSync {
    if (instance) return instance
    const file = getDbFile()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    instance = new DatabaseSync(file)
    migrate(instance)
    return instance
}

/** 主动初始化：供启动插件调用，确保种子数据先于设置加载 */
export function initDb(): DatabaseSync {
    return getDb()
}

/** 关闭连接（测试用） */
export function closeDb(): void {
    instance?.close()
    instance = null
}
