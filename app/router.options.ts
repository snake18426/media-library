/**
 * 路由滚动行为。
 *
 * 站点用的是浏览器主滚动条（layout 里 .app-shell 为自然文档流、顶栏 sticky），
 * 所以 Nuxt 默认行为基本够用，这里只补两点：
 * 1) 同页只改 query（筛选、翻页、排序）不跳回顶部；
 * 2) 页内锚点留出吸顶栏的高度。
 */
import type { RouterConfig } from '@nuxt/schema'

export default <RouterConfig>{
    scrollBehavior(to, from, savedPosition) {
        // 后退 / 前进：浏览器记的位置优先
        if (savedPosition) return savedPosition
        // 同页筛选、翻页不打断阅读位置
        if (to.path === from.path) return false
        // 页内锚点：留 76px 给吸顶栏
        if (to.hash) return { el: to.hash, top: 76, behavior: 'smooth' }
        return { top: 0 }
    }
}
