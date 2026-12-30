/** 客户端路由守卫：未登录跳转 /login，需要改密时跳转 /setup。 */
export default defineNuxtRouteMiddleware(async (to) => {
    // 服务端渲染阶段跳过（接口在客户端带 cookie 请求）
    if (import.meta.server) return

    const publicPages = ['/login', '/setup']
    if (publicPages.includes(to.path)) return

    let status: { authenticated?: boolean; needChangePassword?: boolean }
    try {
        status = await $fetch<{ authenticated?: boolean; needChangePassword?: boolean }>('/api/auth/status')
    } catch {
        return navigateTo('/login')
    }
    if (!status.authenticated) return navigateTo('/login')
    if (status.needChangePassword && to.path !== '/setup') return navigateTo('/setup')
    if (!status.needChangePassword && to.path === '/setup') return navigateTo('/')
})
