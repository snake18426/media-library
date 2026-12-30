/** 站点级共享状态：由 app.vue 在 SSR 阶段写入，布局 / 登录页 / 设置页共用。 */
import type { ThemeMode } from './theme.ts'

export const useSiteName = () => useState<string>('vt-site-name', () => '媒体库')
export const useCaptchaEnabled = () => useState<boolean>('vt-captcha-enabled', () => false)
/** 系统默认外观（服务端设置），用于首帧就定下 html.dark */
export const useDefaultTheme = () => useState<ThemeMode>('vt-default-theme', () => 'system')
