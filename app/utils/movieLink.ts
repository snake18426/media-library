/**
 * 影片详情页链接：优先用数据库分配的 uid（/movie/1234），
 * 没有 uid 的老数据退回 md5 id。两套链接服务端都认。
 */
export const movieLink = (item: { id: string; uid?: number } | null | undefined): string => {
    if (!item) return '/library/all'
    return item.uid ? `/movie/${item.uid}` : `/movie/${item.id}`
}
