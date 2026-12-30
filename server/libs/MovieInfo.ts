/** 影片信息默认值类，供扫描时创建空对象。 */
class MovieInfo {
    title = ''
    code = ''
    plot = ''
    releaseDate = ''
    runtime = ''
    series = ''
    director = ''
    studio = ''
    maker = ''
    score = ''
    sourceUrl = ''
    actors: string[] = []
    genres: string[] = []

    sourceFolder = ''
    sourceFileName = ''
    filePath = ''
    id = ''
    inSubfolder = false
    fileName = ''
    extension = ''
    uncensored = false
    aiUncensored = false
    chineseSubtitle = false
    multiPart = false
    hasPoster = false
    hasFanart = false
    hasImages = false
    hasMetadata = false
    organized = false
    folder = ''
    fileSize = 0
    fanartUrl = ''
    posterUrl = ''
}

export default MovieInfo
