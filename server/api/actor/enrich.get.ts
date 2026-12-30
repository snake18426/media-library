/** 演员补全进度：页面在补全期间轮询，返回阶段文案、百分比与结果。 */
import { getEnrichState } from '../../service/actor/enrich.ts'

export default defineEventHandler(() => getEnrichState())
