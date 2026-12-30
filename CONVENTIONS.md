# 代码规范与设计原则

这份文件是干活时的检查表，不是风格说明书。它与实现冲突时，优先改文档；确实要破例，就在提交信息里写清原因。

## 运行环境

- **全流程 Bun**：`bun install / dev / build / test`。Node 只作为 Nitro 的兼容目标，不在开发流程里出现。
- Bun 默认不跑依赖的 postinstall，白名单在 `package.json` 的 `trustedDependencies`（canvas / esbuild / ffmpeg-static / ffprobe-static）。改这个列表前先确认 ffmpeg 二进制不会丢。
- 生产镜像只保留 `.output`；canvas 与 ffmpeg 二进制由 Nitro 实体化到 `.output/server/node_modules`，`server/libs/canvas.ts` 优先从那里解析。

## 目录职责

| 目录 | 只放什么 | 不该出现 |
| --- | --- | --- |
| `app/pages` | 路由页面，组合组件与调用接口 | 直接读写 SQLite、直接调 ffmpeg |
| `app/components` | 可复用视图与弹窗 | 业务规则、持久化 |
| `app/composables` | 跨页面状态与请求封装 | 与具体页面强绑定的逻辑 |
| `server/api` | 参数校验 + 调 service + 错误映射，**保持薄** | 循环里的重活、几百行编排 |
| `server/service` | 业务编排、任务执行器、外部源 | 视图层概念 |
| `server/db` | 一切 SQL、迁移、行 ↔ 对象映射 | 业务判断、网络请求 |
| `server/libs` | 无状态工具（路径、ffmpeg、canvas、NFO） | 读写数据库 |

一条判断：**能在 `db/` 里用纯函数测完的，就不要塞进接口里。**

## 命名与语言

- 标识符（变量 / 函数 / 文件 / 目录 / 表 / 列）一律英文；注释、文案、提交信息用中文。
- **持久化契约字段保留中文**（如 `番号` 在配置 JSON / NFO 映射里）——改名会让已有配置与媒体库失效。类型定义见 `types.ts`。
- 布尔量用 `is / has / can / should` 前缀；`organized`、`uncensored` 这类历史字段名保持不变。
- 文件名与组件名用大驼峰（`MovieCard.vue`），组合式函数用 `useXxx`，服务端工具用动词开头。

## 接口风格

- **只用 GET / POST**：查询走 GET + query，写入走 POST + JSON body。需要 id 的写操作把 id 放进 body（`POST /api/libraries/update`），不用 PUT / PATCH / DELETE。
- 成功 `useOkRes()`，失败 `useErrorRes()` 并配 `setResponseStatus`；错误信息写给用户看的**下一步**，不是给堆栈看的道歉。
- 长任务一律「接口只创建任务，执行器在服务端跑」：返回 `taskId`，进度经 WebSocket + 任务表呈现，重启后按参数重建执行器仍可重试。

## 性能红线

Bun 是单线程事件循环，**一次同步阻塞 = 全站卡顿**。以下在请求链与扫描链上一律禁止：

```ts
spawnSync / execFileSync      // 一次 ffprobe 就是 100~500ms 的停摆
fs.statSync / existsSync      // 网络盘（SMB / NFS）上几千次能卡十几秒
readFileSync                  // 大文件尤其
```

替代写法：`execFile` + `await`、`fs.promises.stat / access`、`withTransaction` 里控制单次写入量。

实测过两次同类事故：扫描 286 部片时 `/api/home` 的 p95 从 33ms 涨到 **9739ms**，根因分别是同步 ffprobe 与每部片 8 次同步 stat。改异步后回到 50ms。

其他约定：

- 批量写库用一次事务，但单事务行数控制在几百行内（实测 458 行 ≈ 133ms）。
- 抽帧 / 缩略图这类重活加并发上限（现有：抽帧 2 路，缩略图 inflight 去重）。
- 缓存按**源文件 mtime** 失效，别让用户手动清缓存。

## 数据库

- 所有 SQL 只出现在 `server/db/`；`withTransaction` 包裹多语句写入。
- 内存列表（`globalState.movies`）是读路径的缓存，**写库必须同时更新内存**，否则重启前后行为不一致。
- 迁移：`SCHEMA_VERSION` 单调递增，每版一个幂等函数，挂在 `migrate()` 里按 `current < N` 执行。要求：
  1. **幂等**：重复运行不报错（先用 `hasColumn` / `IF NOT EXISTS` 判断）。
  2. **顺序敏感**：依赖新列的旧迁移（如回填）必须排在结构变更之后。
  3. 表重建（改主键 / 删列）时记得**重建索引**，索引 SQL 里出现被删列要改写或去掉。
  4. 数据修正类迁移打印影响行数，便于回看。
- `ON CONFLICT ... DO UPDATE` 的 `SET` 里必须包含**所有参与语义的列**——漏掉状态列就会「更新了内容却没更新归属」（踩过）。

## 服务端错误与日志

- 不吞异常：`catch` 后要么返回可读错误，要么写日志再抛。
- 任务内的日志用 `logTask(level, stage, message)`（自动挂到当前 taskId）；面向终端排查的才用 `console.warn`。
- 日志里带番号 / 路径 / 时间点，别只写「失败了」。

## 前端

- 样式全部走 `app/assets/css/main.css` 的 `--app-*` 变量，不新增裸色值；暗色主题靠变量自动跟随。
- **Grid 行里不要放条件渲染的单元格**：条件缺席会让后面的列整体串位（日志按钮曾因此左移 42px）。要么常驻元素，要么显式 `grid-column`。
- 图片必须两条防线：`hasPoster / hasFanart` 这类标记先挡一道，`@error` 再兜一道；没图就显示文字占位（「无封面」），不要出现破图图标。
- 交互控件要么禁用要说明理由（`删除原始文件夹` 在重命名关闭时禁用并提示前置条件），不要让用户猜。
- 移动端按 390 / 768 / 1080 / 1440 四档检查；表格在窄屏隐藏次要列，不硬挤。
- 动效只做「编排好的一次入场」与响应式反馈，不对每个 hover 加速度。

## 文案

- 主动语态、句子大小写、口语化；按钮说什么，反馈就说什么（「保存资料」→「资料已更新」）。
- 空状态与错误指向下一步：「还没有剧照，点右上角『上传剧照』添加。」而不是「暂无数据」。
- 不用问号兜底，不道歉；不确定就写明发生了什么、用户能做什么。

## 测试

- 数据层与纯函数必须有 `bun:test` 用例：迁移、`allocateUid`、路径去重、图片解析、字幕转换、任务参数重建。
- 改行为要**同时**改用例；修 bug 先补一条能复现的用例再修。
- `bun test` 与 `bun run typecheck` 全绿才算完成；`bun run lint` 零 error（warning 允许存在但别新增）。

## 提交

- 格式：`type(scope): 中文一句话`，`type ∈ feat / fix / refactor / perf / style / docs / test / chore`。
- 正文写「为什么」与实测数据（前后对比、库表变化、页面效果），不写「修改了某某文件」。
- 一次提交只做一件事；重构与行为变更分开。
- 破坏性变更（改名、迁移、接口参数变化）在正文里显式标注，并给升级步骤。

## 设计原则

1. **一处用力**：每个页面只有一个视觉重点，其余安静。金色只留给「当前状态 / 主动作」。
2. **信息优先于装饰**：能用一个数字说清的，不做图表；能用一个标签说清的，不做卡片套卡片。
3. **可逆**：破坏性操作（删文件、覆盖图）要么可撤销，要么前置条件可见。
4. **同一概念只有一个词**：`库 / 影片 / 整理 / 扫描` 前后一致，别在文案里换同义词。
