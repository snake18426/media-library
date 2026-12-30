/**
 * 轻量日志：调试信息按环境门控，生产环境静默；真实错误一律走 console.error。
 * 开发环境（NODE_ENV 非 production）或显式 NUXT_DEBUG=1 时输出。
 */
const debugEnabled = process.env.NUXT_DEBUG === '1' || process.env.NODE_ENV !== 'production'

/** 开发期调试轨迹：请求来源、扫描/刮削步骤等信息，生产环境不输出。 */
export const debug = (...args: unknown[]): void => {
    if (debugEnabled) console.log(...args)
}
