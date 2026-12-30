/** 读取整理参数（过滤密钥字段）。 */
import { globalState } from '../../libs/globalState.ts'

export default defineEventHandler(() => {
    // 密钥字段只存在于内存，永不通过接口返回
    const publicSettings = { ...globalState.scrapeSettings }
    return publicSettings
})
