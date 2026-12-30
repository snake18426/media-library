/** 播放器全局状态：任意页面都能调起同一个播放器。 */

/** 正在播放的影片；为 null 表示播放器未初始化 */
export const usePlayerMovie = () => useState<MovieListItem | null>((): MovieListItem | null => null)
/** 播放器可见性 */
export const usePlayerVisible = () => useState<boolean>(() => false)

/** 打开播放器：影片详情、卡片、将来的其他入口都走这里 */
export const openPlayer = (movie: MovieListItem): void => {
    // 播放接口只认 uid（后端仍兼容 md5），这里把 id 换成对外编号，避免界面里再出现 32 位哈希
    usePlayerMovie().value = movie.uid ? { ...movie, id: String(movie.uid) } : movie
    usePlayerVisible().value = true
}
