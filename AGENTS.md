# AGENTS.md

给在本仓库里干活的人（或 AI 编码代理）。先读这一份；产品说明与部署在 [README.md](./README.md)，硬性规范在 [CONVENTIONS.md](./CONVENTIONS.md)。两份文档说法不一致时，以 CONVENTIONS.md 为准，并顺手把文档改对。

## 这是什么

**media-library**：把自己的影片目录变成一个能搜索、能播放、有封面和背景图的私人媒体库。扫描 → 自动补资料与图片 → 按模板归档 → 网页浏览与转码播放。

- 技术栈：Nuxt 4 + Nitro v3 + Vue 3 + TDesign，全 TypeScript；全流程用 **Bun**（`bun install / dev / build / test`）。
- 存储：SQLite（`node:sqlite`，`data/library.db`）是唯一索引，不依赖外部数据库；单进程单机部署，一个管理员账号（`data/auth.json`）。

## 开工前

```bash
bun install
bun run dev        # http://127.0.0.1:9191
bun test           # bun:test，30 个文件 / 242 用例
bun run typecheck  # nuxi typecheck
bun run lint       # eslint .
bun run fmt        # bun fmt
bun run build      # 生产产物 → .output（bun .output/server/index.mjs 启动）
```

- 首次启动自动建库、建默认账号 `admin / admin123`（生产首次登录强制改密）。
- 数据全在 `NUXT_DATA_DIR`（默认 `./data`）：`library.db`、`auth.json`、`actors/`、`thumbs/`。
- 完成标准：`bun test`、`bun run typecheck`、`bun run lint` 全绿（lint 零 error，warning 不新增）；改行为要同时改/补用例。

## 仓库地图

| 位置 | 职责 |
| --- | --- |
| `app/pages/` | 路由页面：首页、库、影片详情、整理、收藏、演员、历史、`/system/*` 控制台等 |
| `app/components/` | 可复用视图与弹窗（`library/`、`movie/`、`system/`、`player/`…） |
| `app/composables/` | 跨页状态、SSE、播放、主题、取图规则（`itemImages.ts`）、取帧几何（`frameGeometry.ts`） |
| `server/api/` | HTTP 接口，保持薄：校验参数 → 调 service / db → 返回（约 98 个 handler） |
| `server/service/` | 业务编排：`scan/`、`scrape/`、`jobs/`、`datasources/`、`settings/`、`taskQueue.ts` |
| `server/db/` | 所有 SQL、迁移、行 ↔ 对象映射；`query.ts` 负责列表筛选/排序/分页 |
| `server/libs/` | 无状态工具：路径、布局命名、ffmpeg、canvas、SSE、转码会话、字幕、NFO |
| `server/plugins/` | 启动顺序 0→5：polyfill → 默认状态 → 建库/加载设置 → 定时扫描 → 演员回填 → 转码空闲回收 |
| `types.ts` / `types.d.ts` | 前后端共享类型契约（含中文字段名，见下） |
| `tests/` | `bun:test` 单测（每例用 mkdtemp 临时数据目录，不碰真实 `data/`） |
| `scripts/` | 运维脚本：重建演员头像、清理孤儿图片、迁移缓存目录 |
| `deploy/`、`Dockerfile*`、`docker-compose.fnos.yml` | 部署模板 |

## 架构约定（照着做就不会错）

### 接口与鉴权

- **只用 GET / POST**。查询 GET + query；写入 POST + JSON body，id 放 body（`POST /api/libraries/update`），不用 PUT / PATCH / DELETE。
- 成功返回 `useOkRes()`；失败 `useErrorRes()` 并 `setResponseStatus(event, 4xx)`。错误文案写给用户看的下一步，不写堆栈。
- **鉴权是全局中间件** `server/middleware/auth.ts`：除 `/login`、`/setup`、`/api/auth/*`、`/api/appearance`、`/_nuxt/*` 与少数静态文件外一律要求登录；未登录接口 401、页面 302 到 `/login`。新接口自动受保护，别把自己加进公开名单。
- 读文件 / 串流 / 下载前先过 `server/libs/securePath.ts` 的 `resolveMediaFile()`（限制在已注册媒体库目录内）；不要直接拿请求里的路径去 `fs`。
- 前端路由守卫在 `app/middleware/auth.global.ts`（客户端校验登录与强制改密）。

### 长任务与实时推送

- 长任务一律「接口只建任务，执行器在服务端跑」：`createTask(type, params)`（`server/service/taskQueue.ts`）返回 `taskId`；执行器在 `server/service/jobs/`，按 `type + params` 重建，重启后仍可重试。现有类型：`scan` / `scrape` / `actor` / `integrity`。
- 任务内日志用 `logTask(level, stage, message)`（自动挂当前 taskId）；调试用 `server/utils/logger.ts` 的 `debug()`（生产静默）。
- **实时推送是 SSE，不是 WebSocket**：服务端 `sendToClients(type, data)`（`server/libs/sendToClients.ts`，底层 `sseHub.ts` 内存订阅），订阅端点 `GET /api/events/sse`（cookie 鉴权、25s 心跳、`hello` 握手）。`server/routes/` 已空，别再加 WS 路由。
- 前端只有一条 EventSource 连接：`app/composables/events.ts`，在 `App.vue` 初始化；消息类型看 `wsMessages`（名字带 ws 是历史）。**SSE 回调不在 setup 上下文，不要在里面调 Nuxt composable**——依赖通过 `EventChannelDeps` 注入。

### 数据层

- 所有 SQL 只在 `server/db/`；当前 `SCHEMA_VERSION = 28`（`server/db/index.ts`）。
- 加字段 / 改表：`SCHEMA_VERSION` +1，在 `migrate()` 挂一个幂等函数（`IF NOT EXISTS` / `hasColumn` 兜底）；迁移顺序敏感，重建表要重建索引；建表与写版本号必须在同一事务内。
- 读路径缓存 `globalState.movies`：**写库必须同步内存**，否则重启前后行为不一致。
- 列表筛选 / 搜索 / 排序 / 分页走 `server/db/query.ts`（分页下沉 SQL），不要回到「全量读内存再 filter + splice」。
- 目录 / 文件命名（子目录或扁平、NFO、海报、背景图、分集）只从 `server/libs/movieLayout.ts` 取；别在别处手拼路径。

### 设置

- 按页面分 section：`server/service/settings/sections.ts`（`scrape` / `sources` / `collect` / `rename` / `covers` / `library` / `playback` / `appearance`）。一页一个接口 `/api/settings/{section}`，读只回自己的键，写只碰自己的字段。
- 默认值与可编辑字段白名单在 `server/config/defaults.ts`，类型在 `types.ts`。**持久化字段名（含中文字段）是契约，不要改名**。

### 刮削与图片

- 数据源在 `server/service/datasources/<SITE>/`（AVMOO / AVSOX / JAVBUS / JAVDB / JAVLIBRARY / JAVRATE），统一在 `registry.ts` 注册；站点专用清洗放各自 `fetchInfo`，不进通用流程。
- 刮削流水线：`server/service/scrape/1.fetchMetadata.ts` → … → `8.extras.ts`，由 `index.ts` 编排；重跑是可重复动作，按新资料重算目录。
- 图片保存 / 删除统一走 `server/service/scrape/movieImage.ts`（同步 `hasPoster` / `hasFanart` / `hasImages` / `organized`）。
- 前端取图规则只在 `app/composables/itemImages.ts`：`posterImageUrl` 只认 `hasPoster`，`fanartImageUrl` 只认 `hasFanart`，没图返回 null → 显示文字占位（「无封面图」「无背景图」）。不要绕过它自己拼 `/api/image/...`。

### 播放

- 三态决策 `planPlayback()`（direct / remux / transcode）；转码会话有并发上限（3 路）和空闲回收，统一走 `server/libs/transcodeSessions.ts`，不要自己起孤儿 ffmpeg。
- 生产包用 Bun 预设运行（`nitro.preset: 'bun'`，`nuxt.config.ts` 里注释写了原因），不要随手改。

## 红线（踩了会出事故）

1. **请求链与扫描链禁止同步阻塞**：`spawnSync` / `execFileSync` / `statSync` / `existsSync` / `readFileSync` 一律禁止；用 `execFile` + `await`、`fs.promises.*`。Bun 单线程，实测一次同步 ffprobe 就让 `/api/home` p95 从 33ms 涨到 9.7s。
2. **别拿真实数据做破坏性实验**：测试用 `mkdtempSync` + `NUXT_DB_PATH` 指向临时目录（见 `tests/*.test.ts`）；不要删真实 `data/` 或用户的媒体文件。
3. **样式只用 `app/assets/css/main.css` 的 `--app-*` 变量**，不写裸色值；暗色主题靠变量跟随。
4. **图片两条防线**：`hasPoster` / `hasFanart` 先挡，`@error` 再兜；宁可文字占位也不要破图图标。
5. **Grid 行里不要放条件渲染的单元格**：缺席会让后面的列整体串位。
6. 交互控件被禁用要写清原因；破坏性操作要么可撤销，要么前置条件可见。
7. 文案：主动语态、按钮说什么反馈就说什么；空状态 / 错误指向下一步，不道歉、不写「暂无数据」。

命名、目录职责、迁移、提交信息格式（`type(scope): 中文一句话`，正文写「为什么」与实测数据）与设计原则都在 [CONVENTIONS.md](./CONVENTIONS.md)，动代码前过一遍。

## 常见改动怎么做

- **新接口**：`server/api/<域>/<动作>.{get,post}.ts` → 校验参数 → 调 `server/service/*` 或 `server/db/*` → `useOkRes()`。业务逻辑不进 handler。
- **新任务类型**：`server/service/jobs/<name>.ts` 写执行器 → `jobs/index.ts` 的 `resolveExecutor` 注册 → `types.ts` 的 `TaskRecord['type']` 加字面量 → 补参数还原测试。
- **新设置项**：`types.ts` 加字段 → `config/defaults.ts` 默认值与白名单 → `settings/sections.ts` 归到对应 section → 页面 `SystemSettingsPage`。不要恢复大而全的 `/api/settings`。
- **新数据源**：`server/service/datasources/<NAME>/`（实现约定的 info / search 入口）→ `registry.ts` 注册 → `types.ts` 的 `SiteKey`。
- **改表**：`server/db/index.ts` 加幂等迁移 + `SCHEMA_VERSION` +1 + `tests/db.test.ts` 补用例。

## 容易踩的坑

- **dev 首请求很慢**（冷启动首次现场编译整棵组件树，几十秒；之后同路由约 0.2s），别当成接口慢去查后端。
- **dev 默认只监听 `127.0.0.1`**（`NUXT_DEV_HOST` 可改）；dev 模式没有鉴权，别绑 `0.0.0.0`。
- **同端口反复重启 dev**：后起的进程 `EADDRINUSE` 退出，老进程还活着。用 `netstat` 看端口 PID，别只看后台任务状态。
- **删掉 `.nuxt` 后**先跑一次 `dev` 或 `build` 再 `typecheck`，否则路由类型是 0 条，会冒出一堆假错误。
- **`bun run lint` 保持 `eslint .`**：曾写成 `bun lint` 导致脚本自递归卡死。
- **Vue `<script setup>` 的 TDZ**：`watch(x, fn, { immediate: true })` 必须放在 `x` 声明之后，否则运行时报错。
- **列表页数据**用 `useFetch` 的 `data` 经 computed 派生，不要 `onResponse` 里给 ref 赋值（payload 命中时不执行，SSR/客户端不一致）。列表页是 keepalive 的（`/library/:id`、`/organize`、`/system/tasks`），返回时靠 `useMovieListOwner` / 版本号决定是否重拉。
- **Windows 路径大小写**：同一文件可能以不同大小写出现，路径比较/去重按平台大小写不敏感处理（参考 `server/libs/videoFile.ts` 的 `samePathKey` 与 `resolveVideoParts`）。
- **不要绕过 `itemImages.ts`** 拼 `/api/image/...`；不要把条件 `v-if` 塞进 grid 行。

## 找答案的顺序

1. 当前工作区代码（有未提交改动时以工作区为准）。
2. `git log`：提交信息里写了「为什么」和实测数据，往往比文档新。
3. `.workbuddy/memory/`：按天的工作日志与 `MEMORY.md`（历史决策、事故与踩坑）。
4. `README.md`：产品能力、页面、配置与部署；`CONVENTIONS.md`：规范与红线。
