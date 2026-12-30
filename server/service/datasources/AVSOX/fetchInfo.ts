/** AVSOX 详情解析：读取标题、发行日期、导演、演员、类别等字段。 */
import { $fetch } from 'ofetch'
import { debug } from '../../../utils/logger.ts'
import * as cheerio from 'cheerio'

export async function getMovieInfo(movieInfo: ScrapeInfo, userAgent: string): Promise<void> {
    debug('请求 ' + movieInfo.sourceUrl)
    const headers = {
        referer: movieInfo.searchUrl,
        'user-agent': userAgent
    }
    const pageHtml = (await $fetch(movieInfo.sourceUrl, { headers })) as string
    if (!pageHtml) {
        throw new Error('详情页内容为空')
    }
    const $ = cheerio.load(pageHtml)

    movieInfo.title = $('h3').text().trim()
    movieInfo.title = movieInfo.title.replace(movieInfo.code, '').trim()
    movieInfo.fanartUrl = $('a[class=bigImage]').attr('href')

    const info = $('div[class="col-md-3 info"]')
    const infoList = info.children('p')
    infoList.each(function (i, ele) {
        const spans = $(ele).find('span')
        const text = $(ele).text().trim()
        const name = spans.first().text()
        const value = spans.last().text()
        if (value) {
            if (name === '识别码:') {
                movieInfo.code = value.trim()
            } else if (name === '发行时间:') {
                movieInfo.releaseDate = text.replace(name, '').replace('\n', '').trim()
            } else if (name === '长度:') {
                movieInfo.runtime = text.replace(name, '').replace('\n', '').trim()
            } else if (name === '导演:') {
                movieInfo.director = text.replace(name, '').replace('\n', '').trim()
            }
        }
        if (text === '系列:') {
            movieInfo.series = $(infoList[i + 1])
                .text()
                .replace(name, '')
                .replace('\n', '')
                .trim()
        } else if (text === '制作商:') {
            movieInfo.maker = $(infoList[i + 1])
                .text()
                .replace(name, '')
                .replace('\n', '')
                .trim()
        } else if (text === '发行商:') {
            movieInfo.studio = $(infoList[i + 1])
                .text()
                .replace(name, '')
                .replace('\n', '')
                .trim()
        } else if (text === '类别:') {
            movieInfo.genres = []
            movieInfo.genres = $(infoList[i + 1])
                .find('span[class=genre]')
                .map(function (j, el) {
                    return $(el).text().trim()
                })
                .get()
        }
    })

    movieInfo.actors = []
    const stars = $('a[class="avatar-box"]>span')
    movieInfo.actors = stars
        .map(function (j, el) {
            return $(el).text().trim()
        })
        .get()
}
