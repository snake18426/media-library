/** 播放器纯格式化函数：不依赖组件状态，便于复用与单测。 */

/** 码率（bps）→ 可读文案 */
export const formatBitrate = (bps: number): string => {
    if (!bps) return '—'
    if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`
    return `${Math.round(bps / 1000)} kbps`
}

/** 秒数 → mm:ss / hh:mm:ss */
export const formatTime = (seconds: number): string => {
    if (!Number.isFinite(seconds) || seconds < 0) return '00:00'
    const total = Math.floor(seconds)
    const hour = Math.floor(total / 3600)
    const minute = Math.floor((total % 3600) / 60)
    const second = total % 60
    const pad = (value: number): string => String(value).padStart(2, '0')
    return hour ? `${hour}:${pad(minute)}:${pad(second)}` : `${pad(minute)}:${pad(second)}`
}
