/** SSR 兼容：为服务端补 requestAnimationFrame 等浏览器 API。 */
// TDesign 等组件在 SSR 渲染期间会调用 requestAnimationFrame，Node 环境无此 API。
// 提供 no-op polyfill，避免 SSR 500。真实交互仍在浏览器端执行。
if (typeof globalThis.requestAnimationFrame !== 'function') {
    globalThis.requestAnimationFrame = (callback) => setTimeout(() => callback(Date.now()), 16)
}
if (typeof globalThis.cancelAnimationFrame !== 'function') {
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id)
}

export default defineNitroPlugin(() => {})
