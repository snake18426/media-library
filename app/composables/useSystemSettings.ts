/**
 * 表单式设置页的数据层：站点与外观、播放两页共用。
 * 刮削那几个分区字段多、还带纯文本规则，页面自己管，不走这里。
 * 一个页面一个接口（/api/settings/{scope}），读只回本页字段，写只提交本页字段。
 */
import type { FetchOptions } from 'nuxt/app'
import { createEmptyAppSettings } from '../../types.ts'
// 仅类型导入，编译时会被擦除，不会把服务端代码带进客户端包
import type { EncoderInfo } from '../../server/libs/ffmpeg.ts'

/** 与 server/service/settings/sections.ts 的分区一一对应 */
export type SettingsScope = 'playback' | 'appearance'

/** 分区接口的返回体：只有本页那几个键 */
type SectionResponse = Partial<AppSettings> & {
    transcodeAvailable?: boolean
    ffmpegPath?: string
    encoders?: EncoderInfo[]
    encoderInUse?: string
}

export const useSystemSettings = async (scope: SettingsScope) => {
    // SSR 阶段要转发 cookie，否则设置接口直接 401
    const request = useRequestFetch()
    // 共享状态在 setup 阶段取好，保存回调里不再在 setup 外调 useState
    const siteName = useSiteName()
    const defaultTheme = useDefaultTheme()
    const captchaEnabled = useCaptchaEnabled()
    const settings = ref<AppSettings>(createEmptyAppSettings())
    const saving = ref(false)
    /** 运行时能力：ffmpeg 是否可用、用哪个二进制（只有播放页有） */
    const transcodeAvailable = ref(false)
    const ffmpegPath = ref('')
    const encoders = ref<EncoderInfo[]>([])
    const encoderInUse = ref('cpu')
    const detecting = ref(false)

    /** 把分区返回的键合并进本地对象，模板始终按一份 settings 取值 */
    const merge = (res: SectionResponse): void => {
        if (res.playbackSettings) settings.value.playbackSettings = { ...settings.value.playbackSettings, ...res.playbackSettings }
        if (res.appearance) settings.value.appearance = { ...res.appearance }
        if (res.site) settings.value.site = { ...res.site }
        transcodeAvailable.value = Boolean(res.transcodeAvailable)
        ffmpegPath.value = res.ffmpegPath || ''
        encoders.value = res.encoders || []
        encoderInUse.value = res.encoderInUse || 'cpu'
    }

    const load = async (refreshEncoders = false): Promise<void> => {
        const query = refreshEncoders && scope === 'playback' ? '?refreshEncoders=1' : ''
        merge((await request(`/api/settings/${scope}${query}`)) as SectionResponse)
    }

    /** 只装本页字段：服务端也只认这些键，别页配置不受影响 */
    const buildPayload = (): Record<string, unknown> =>
        scope === 'playback'
            ? { playbackSettings: settings.value.playbackSettings }
            : { site: settings.value.site, appearance: settings.value.appearance }

    const save = async (): Promise<boolean> => {
        saving.value = true
        try {
            await $fetch(`/api/settings/${scope}`, { method: 'POST', body: buildPayload() } as FetchOptions)
            if (scope === 'appearance') {
                // 顶栏名称、页面标题与默认主题立刻跟着变，不用等刷新
                siteName.value = settings.value.site.name.trim() || '媒体库'
                defaultTheme.value = settings.value.appearance.theme
                captchaEnabled.value = settings.value.site.captchaEnabled
            }
            await MessagePlugin.success('设置已保存')
            return true
        } catch (err) {
            MessagePlugin.error(toErrorMessage(err, '保存失败'))
            return false
        } finally {
            saving.value = false
        }
    }

    /** 重新跑一次编码器探测（每个编码器都会试编码，比较慢） */
    const reloadEncoders = async (): Promise<void> => {
        detecting.value = true
        try {
            await load(true)
            await MessagePlugin.success('编码器已重新检测')
        } catch (err) {
            MessagePlugin.error(toErrorMessage(err, '检测失败'))
        } finally {
            detecting.value = false
        }
    }

    await load()
    return { settings, saving, load, save, transcodeAvailable, ffmpegPath, encoders, encoderInUse, detecting, reloadEncoders }
}
