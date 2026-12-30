/** NFO 读写：解析 XML 为影片信息，或按影片信息生成 NFO。 */
import path from 'path'
import type { ElementCompact } from 'xml-js'
import { generateXmlFile, parseXmlFile } from './xml.ts'
import MovieInfo from './MovieInfo.ts'
import { nfoName } from './movieLayout.ts'

/**
 * 解析 NFO 文件为影片信息。
 * NFO 不存在或缺少 movie 根节点时返回 null。
 * @param filePath .nfo 文件绝对路径
 */
export async function parseNfoFile(filePath: string): Promise<MovieInfo | null> {
    if (!filePath) {
        throw new Error('nfo文件路径参数没有！')
    }
    const info = (await parseXmlFile(filePath)) as ElementCompact | null
    if (!info?.movie) {
        return null
    }
    const movie = info.movie
    const starList: string[] = Array.isArray(movie.actor)
        ? movie.actor.map((actor: { name?: { _text?: string } }) => actor.name?._text ?? '')
        : movie.actor
          ? [movie.actor.name?._text ?? '']
          : []
    const genreList: string[] = Array.isArray(movie.genre) ? movie.genre.map((genre: { _text?: string }) => genre._text ?? '') : []
    const movieInfo = new MovieInfo()
    /*
     * 不是所有 NFO 都规范：手搓的、别的工具导出的可能缺 <num>，也可能只有 <title>。
     * 以前这里直接取 movie.num._text，缺一个字段整次扫描就抛 undefined 挂在半路。
     * 番号缺失时退回文件名（NFO 和视频同名是约定），标题缺失就留空，后面刮削会补。
     */
    const num = (movie.num?._text ?? '').trim()
    const rawTitle = (movie.title?._text ?? '').trim()
    movieInfo.code = num || path.parse(filePath).name
    movieInfo.title = num ? rawTitle.replaceAll(num, '').trim() : rawTitle
    movieInfo.plot = movie.plot?._text
    movieInfo.releaseDate = movie.premiered?._text
    movieInfo.runtime = movie.runtime?._text
    movieInfo.series = movie.set?._text
    movieInfo.director = movie.director?._text
    movieInfo.studio = movie.studio?._text
    movieInfo.maker = movie.maker?._text
    // 评分：写回 NFO 时用 <rating>，读回来保持同一字段
    movieInfo.score = movie.rating?._text ?? ''
    movieInfo.sourceUrl = movie.website?._text
    movieInfo.actors = starList
    movieInfo.genres = genreList
    return movieInfo
}

/**
 * 按影片信息生成 NFO（写入 movieInfo.folder 下）。
 * 标题、演员、类别、系列等信息会同时写入对应的 XML 标签。
 */
export async function generateNfoFile(movieInfo: MovieListItem): Promise<void> {
    const filePath = path.join(movieInfo.folder, nfoName(movieInfo))
    /*
     * <genre> 只放真实类别。
     * 系列 / 导演 / 发行商 / 制作商 已经各自有独立的 XML 字段，混进 genre 会在
     * 「写 NFO → 扫描读回 genres」这条路上越滚越多（曾经把标签页灌成 800 多个，
     * 一半是「制作商:xxx」这种合成项，还带繁简重复）。
     * 想让 Jellyfin 也看到它们，放 <tag> 更合适。
     */
    const genre = [...movieInfo.genres].filter((_) => _)
    const metaTags = [
        movieInfo.series ? '系列:' + movieInfo.series : '',
        movieInfo.director ? '导演:' + movieInfo.director : '',
        movieInfo.studio ? '发行商:' + movieInfo.studio : '',
        movieInfo.maker ? '制作商:' + movieInfo.maker : ''
    ].filter((_) => _)
    // 文件名里的 -U / -C 标记转成标签，刮削完成后随 NFO 一起写入
    const variantTags = [movieInfo.aiUncensored ? 'AI去码' : '', movieInfo.chineseSubtitle ? '中文字幕' : ''].filter((_) => _)
    const tag = [...new Set([...genre, ...metaTags, ...variantTags])]
    const year = movieInfo.releaseDate?.substring(0, 4) ?? ''
    const data = {
        _declaration: {
            _attributes: {
                version: '1.0',
                encoding: 'utf-8',
                standalone: 'yes'
            }
        },
        movie: {
            num: movieInfo.code,
            title: movieInfo.code + ' ' + movieInfo.title,
            plot: movieInfo.plot,
            year,
            premiered: movieInfo.releaseDate,
            runtime: movieInfo.runtime?.replace('分钟', '').replace('分鐘', '').replace('分鍾', '').trim(),
            set: movieInfo.series,
            studio: movieInfo.studio,
            maker: movieInfo.maker,
            director: movieInfo.director,
            actor: movieInfo.actors.map((_) => {
                return {
                    name: _,
                    type: 'Actor'
                }
            }),
            genre,
            tag,
            website: movieInfo.sourceUrl
        }
    }
    return generateXmlFile(filePath, data as ElementCompact)
}
