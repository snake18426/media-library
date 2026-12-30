/**
 * 统计页的「补探测」入口。
 * 实际逻辑搬到了 service/probe/mediaProbe.ts：现在探测不只补分辨率，
 * 还会把每个分集的容器 / 编码 / 音轨写进 item_files。这里保留原来的返回结构。
 */
import { probePendingMedia, type MediaProbeResult } from '../probe/mediaProbe.ts'

export type ProbeResult = MediaProbeResult

export function probeMissingSizes(limit = 60, concurrency = 3): Promise<ProbeResult> {
    return probePendingMedia(limit, concurrency)
}
