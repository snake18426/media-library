/**
 * 影片图片地址：只在「确实有这张图」时才拼 URL。
 *
 * 服务端的 /api/image 没图会返回 404，列表里就会闪一排破图图标。
 * 这里按标记严格判断，两种版式各管各的、互不顶替：
 * - 封面（竖版）：只有 hasPoster 才请求
 * - 背景图（横版）：只有 hasFanart 才请求
 * 缺哪张就由卡片显示对应的文字占位（「无封面图」/「无背景图」），
 * 而不是拿另一张图凑数 —— 横版卡片里塞一张竖版封面，裁掉上下反而更难看。
 *
 * 需要跳过缓存时传 epoch（详情页换图后用它打版本号）。
 */
/** 只要这几项：列表条目、库封面（covers）都能传进来 */
interface ImageItem {
    id: string
    uid?: number
    hasPoster?: boolean
    hasFanart?: boolean
}

const keyOf = (item: ImageItem): string => encodeURIComponent(String(item.uid ?? item.id))

/** 封面地址；没有封面时返回空串（调用方据此显示「无封面图」） */
export function posterImageUrl(item: ImageItem, width: number, epoch = 0): string {
    if (!item.hasPoster) return ''
    const params = [`name=poster`, `key=${keyOf(item)}`, `w=${width}`]
    if (width <= 480) params.push('thumb=1')
    if (epoch) params.push(`v=${epoch}`)
    return `/api/image/movie?${params.join('&')}`
}

/** 背景图地址；没有背景图时返回空串，别发注定 404 的请求 */
export function fanartImageUrl(item: ImageItem, width: number, epoch = 0): string {
    if (!item.hasFanart) return ''
    const params = [`name=fanart`, `key=${keyOf(item)}`, `w=${width}`]
    if (width <= 480) params.push('thumb=1')
    if (epoch) params.push(`v=${epoch}`)
    return `/api/image/movie?${params.join('&')}`
}

/** 卡片用：按版式取对应的那张，缺图返回空串（不互相顶替） */
export function cardImageUrl(item: ImageItem, layout: 'poster' | 'fanart', width: number): string {
    return layout === 'fanart' ? fanartImageUrl(item, width) : posterImageUrl(item, width)
}

/** 版式对应的占位文字 */
export const placeholderText = (layout: 'poster' | 'fanart'): string => (layout === 'fanart' ? '无背景图' : '无封面图')
