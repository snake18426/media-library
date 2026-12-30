# 媒体库 media-library

把自己的影片目录变成一个能搜索、能播放、有封面和背景图的私人媒体库。
扫描目录 → 自动补资料与图片 → 按模板归档，剩下的事在网页里点着做。

Nuxt 4 + Nitro，全 TypeScript；索引落 SQLite（`data/library.db`），不依赖外部数据库。
安装、开发、构建、测试**全部用 Bun**。代码规范与设计原则见 [CONVENTIONS.md](./CONVENTIONS.md)。

## 能做什么

| 能力 | 说明 |
| --- | --- |
| **扫描入库** | 递归扫目录，跳过广告与小文件；同一文件只入库一次，重扫是增量 |
| **整理** | 补元数据、写 NFO、下载背景图与海报（可人脸居中裁剪），按模板重命名归档；可反复执行 |
| **播放** | 浏览器直接播：能直连就直连，不行就重封装或实时转码；多分集切换，进度存在服务端 |
| **图片** | 背景图可以用片子里任意一帧；封面可从背景图裁；列表只拉缩略图，无图显示文字占位 |
| **找片** | 按库、番号、标题、演员、标签筛选排序；演员与标签都有档案页 |
| **任务** | 扫描、整理、补演员资料都进队列，带进度、日志、失败明细，可重试 |

## 快速开始

```bash
bun install
bun run dev          # http://localhost:9191
```

首次启动自动建库建表，并生成默认账号 `admin` / `admin123`（登录后强制改密码）。
进「系统设置 → 媒体库」添加一个目录，回首页点「扫描」就能看到片子。

## 上手顺序

1. **加媒体库**：一个库 = 一个目录。库是通用的，里面可以有码无码混放。
2. **扫描**：扫到的片子立刻入库（此时还没整理，可能没图没简介）。
3. **整理**：在「整理」页勾选或全选 → 开始整理，补资料、下图、按模板归档。
   - 不想动文件就关掉「按模板重命名」：只补资料与图片，视频留在原地。
   - 「删除原始文件夹」依赖重命名——文件没搬走就删原目录等于删片源，所以它只在重命名开启时可用。
4. **随时再整理**：整理是可重复动作，单部 / 部分 / 全部都能再跑。

## 页面

| 路由 | 作用 |
| --- | --- |
| `/` | 首页：继续观看、最近添加、随机器 |
| `/library` | 库总览：跨库搜索 + 每个库的入口 |
| `/library/all` | 全部影片，可再按有码 / 无码筛选 |
| `/library/:id` | 单库浏览；扫描只影响本库 |
| `/search` | 搜索结果：字段切换 + 分页 |
| `/movie/:id` | 详情、播放、生成封面、页内编辑、相关推荐 |
| `/history` | 完整观看历史 |
| `/organize` | 整理工作台：扫描、改番号、发起整理 |
| `/system/tasks` | 任务队列、日志、重试 |
| `/system/scrape` 等 | 系统设置 |

## 配置

界面里能改的都在「系统设置」，落库到 `settings` 表：

- **扫描**：文件大小门槛、跳过已有 NFO、是否含图片不全的片子、排除标签、番号匹配规则
- **数据源**：各站点地址、多源优先级、字段级来源、User-Agent、JavRate / JAVDB / JAVBUS / JAVLIBRARY Cookie（JAVDB 支持账号密码+图形验证码登录自动填入）
- **整理**：命名模板（`$code $title $actor $year`）、每部一个子目录或整库平铺、按模板重命名、删除原始文件夹、人脸裁剪
- **播放**：转码开关、最大高度、编码器
- **库与定时扫描**：目录、默认展示方式与排序、按计划自动扫描

环境变量：

```bash
NUXT_DATA_DIR=                # 可选：SQLite / 账号 / 缩略图目录，默认 ./data
```

## 部署

**Docker**（推荐，镜像内已带 ffmpeg / ffprobe）：

```bash
docker build -t media-library:local .    # http://host:9191
docker run -d --name media-library -p 9191:9191 \
  -v ./data:/app/data -v /path/to/media:/app/media media-library:local
docker logs -f media-library
```

只挂两个卷就够：`./data`（SQLite + 账号）与媒体目录。容器非 root 运行，自带健康检查；自建 `docker run` 时补 `--restart unless-stopped`。
镜像约 650MB；宿主已有静态 ffmpeg 时可用 `--build-arg BUNDLE_MEDIA_TOOLS=false` 瘦到 ~424MB。

**GitHub Actions 镜像构建**（手动触发：基础镜像推 GHCR，运行镜像推 Docker Hub）：

1. 在仓库 Secrets 配置 `DOCKERHUB_USERNAME` 与 `DOCKERHUB_TOKEN`（Docker Hub Access Token，权限 Read & Write）
2. Actions → **构建基础镜像**：用 `base.Dockerfile` 构建并推送 `ghcr.io/<owner>/media-library:base-bun1.5.0`
3. Actions → **构建运行镜像**：用 `Dockerfile` 构建并推送 `docker.io/<DockerHub 用户名>/media-library` 的 `latest`、`yy.MMDD.<当天提交数>` 与当前 commit 标签

群晖等直接用预构建镜像的 compose（如 `docker-compose.fnos.yml`）指向 `docker.io/snake18426/media-library:latest`（用户名需与 `DOCKERHUB_USERNAME` 一致）；首次推送后确认 Docker Hub 仓库为公开，否则在 NAS 上先 `docker login`。

**裸机**：

```bash
bun install --frozen-lockfile && bun run build
NUXT_DATA_DIR=/opt/media-library/data bun .output/server/index.mjs
```

开机自启模板在 `deploy/`：

| 文件 | 用途 |
| --- | --- |
| `media-library.service` | systemd 直接跑 Bun |
| `media-library-docker.service` | systemd 拉起 `docker compose up -d` |
| `install-windows-service.ps1` | Windows 任务计划程序 |

> 项目原名 `video-tools`，现已更名 `media-library`：包名、站点默认名、Docker 服务 / 容器 / 镜像名、
> PM2 与 systemd 单元名都跟着换了。老部署升级时 `docker compose up -d --build` 重建一次；
> systemd 需要 `systemctl disable --now video-tools && systemctl enable --now media-library`。

## 数据

`data/` 下的内容（可用 `NUXT_DATA_DIR` 整体挪走）：

| 文件 / 目录 | 内容 |
| --- | --- |
| `library.db` | 影片、库、设置、任务、日志、播放进度（SQLite） |
| `auth.json` | 密码哈希与会话密钥（权限 600） |
| `actors/` | 演员头像原图（小图派生在 `thumbs/actor/`） |
| `thumbs/movie/` · `thumbs/actor/` · `thumbs/frame/` | 影片小图、演员头像小图、播放进度帧（派生缓存，可整体重建；进度帧每片每分集一张） |

重启不需要重新扫描：启动时从 `items` 回填内存列表。库表结构与迁移策略见 [CONVENTIONS.md](./CONVENTIONS.md#数据库)。

## 开发

```bash
bun run dev          # 开发服务器（9191）
bun run build        # 生产构建 → .output
bun test             # bun:test
bun run typecheck    # nuxi typecheck
bun run lint         # ESLint（格式交给 bun fmt）
bun run fmt          # 格式化
```

目录分工：`app/` 页面与组件，`server/api/` 接口（保持薄），`server/service/` 业务与任务，`server/db/` 持久化，`server/libs/` 无状态工具。

改代码前请读 [CONVENTIONS.md](./CONVENTIONS.md)——命名、目录职责、接口风格、数据库迁移、
**性能红线（请求链与扫描链禁止同步子进程 / 同步文件调用）**、前端与文案规范都在里面。
