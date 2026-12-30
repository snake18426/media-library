/** 全站共享的响应式状态（useState 封装）。 */
import { createEmptyMovie } from '../../types.ts'

/**
 * 状态按领域分组：
 *  1. 全局 / 任务状态 —— 扫描刮削进度、加载态、列表版本号，跨页面共享。
 *  2. 媒体库浏览 —— 供 LibraryBrowser / MovieDetail 等库内组件使用。
 *  3. 整理队列 —— 供 organize 整理页与刮削工具条使用。
 *
 * 各领域的 ref 彼此独立，不要跨领域复用同一份列表。
 */

// ─────────────────────────────────────────────────────────────
// 1. 全局 / 任务状态
// ─────────────────────────────────────────────────────────────

/** 顶部提示文案；为空时触发列表刷新 */
export const useNotice = () => useState<string>(() => '')
/** 当前工作状态（scanning / scraping / ...） */
export const useWorkState = () => useState<string>(() => '')
/**
 * 列表数据版本号。
 * 服务端任务结束后由 SSE 事件自增，页面 watch 它去重拉列表，
 * 不依赖提示文案的“有 → 空”转折（整理流程不写提示，靠转折判断会漏刷新）。
 */
export const useListRevision = () => useState<number>(() => 0)

/** SSE 最近一次扫描状态 */
export const useScanState = () => useState<string>(() => '')

/**
 * 播放会话列表版本号。服务端在会话开播 / 关播时经 SSE 自增，
 * 控制台「正在播放」面板 watch 它去重刷新，不再固定轮询。
 */
export const useSseSessionRevision = () => useState<number>(() => 0)
/** 全局 loading 标记 */
export const useLoading = () => useState<boolean>(() => false)

// ─────────────────────────────────────────────────────────────
// 2. 媒体库浏览
// ─────────────────────────────────────────────────────────────

/** 媒体库影片数量 */
export const useMovieCount = () => useState<number>(() => 0)
/** 媒体库影片列表 */
export const useMovieList = () => useState<MovieListItem[]>((): MovieListItem[] => [])
/**
 * 列表数据的「归属签名」：谁最后一次填充了 movieList。
 * library/[id] 是 keepalive 页面，从别的列表页（如 /library/all?searchType=…）退回来时
 * 组件不会重挂，靠这个签名判断共享数据是不是被别人覆盖过，决定要不要重新拉。
 */
export const useMovieListOwner = () => useState<string>('movie-list-owner', () => '')
/** 当前查看 / 编辑的影片详情 */
export const useMovieDetail = () => useState<MovieListItem>(() => createEmptyMovie())
/** 影片详情弹窗可见性 */
export const useMovieDetailVisible = () => useState<boolean>(() => false)

// ─────────────────────────────────────────────────────────────
// 3. 整理队列（待整理 / 已整理）
// ─────────────────────────────────────────────────────────────

/** 已整理视频列表 */
export const useVideoList = () => useState<MovieListItem[]>((): MovieListItem[] => [])
/** 待整理视频列表 */
export const useWaitVideoList = () => useState<MovieListItem[]>((): MovieListItem[] => [])
/** 表格 select-change 返回的是行 key（唯一标识），不是整行对象 */
export const useSelectWaitVideoList = () => useState<(string | number)[]>((): (string | number)[] => [])
