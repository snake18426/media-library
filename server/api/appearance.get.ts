/** 全站默认外观：布局层启动时取一次，用户在个人设置里可覆盖。 */
import { globalState } from '../libs/globalState.ts'

export default defineEventHandler(() => ({
    theme: globalState.appearance?.theme || 'system',
    siteName: globalState.site?.name || '媒体库',
    captchaEnabled: Boolean(globalState.site?.captchaEnabled)
}))
