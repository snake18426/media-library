/** JAVLIBRARY 数据源：当前页面结构解析、搜索列表与 Cookie 合并（全部离线）。 */
import { describe, expect, it } from 'bun:test'
import { globalState } from '../server/libs/globalState.ts'
import { buildSearchUrl, parseSearchResults } from '../server/service/datasources/JAVLIBRARY/search.ts'
import { parseMovieDetail } from '../server/service/datasources/JAVLIBRARY/scrapeInfo.ts'
import { isChallengePage, normalizeJavlibSite, withJavlibraryCookie } from '../server/service/datasources/JAVLIBRARY/http.ts'

const DETAIL_HTML = `<html><head>
<link rel="shortlink" href="//www.javlibrary.com/cn/?v=javli7i3aqy">
</head><body>
<div id="video_title"><h3><a href="?v=javli7i3aqy">IPX-712 禁欲の果て テスト</a></h3></div>
<img id="video_jacket_img" src="https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712pl.jpg">
<div id="video_id" class="item"><div class="header">识别码:</div><div class="text">IPX-712</div></div>
<div id="video_info">
  <div class="item"><div class="header">识别码:</div><div class="text">IPX-712</div></div>
  <div class="item"><div class="header">发行日期:</div><div class="text">2021-08-13</div></div>
  <div class="item"><div class="header">长度:</div><div class="text">180</div></div>
  <div class="item"><div class="header">导演:</div><div class="text">----ZAMPA----</div></div>
  <div class="item"><div class="header">制作商:</div><div class="text">IDEA POCKET</div></div>
  <div class="item"><div class="header">发行商:</div><div class="text">ティッシュ</div></div>
  <div class="item"><div class="header">系列:</div><div class="text">禁欲の果て</div></div>
  <div class="item"><div class="header">类别:</div><div class="text"><a href="?g=1">口交</a><a href="?g=2">劇情</a><a href="?g=3">口交</a></div></div>
  <div class="item"><div class="header">剧情:</div><div class="text">這是一段劇情簡介。</div></div>
</div>
<div id="video_cast">
  <span class="star"><a href="?s=1" title="明里つむぎ">明里つむぎ</a></span>
  <span class="star"><a href="?s=2"><img src="/img/actor2.jpg">演员乙</a></span>
</div>
<div class="previewthumbs">
  <a href="https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712jp-1.jpg"><img src="https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712jp-1.jpg"></a>
  <a href="https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712jp-2.jpg"><img src="https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712jp-2.jpg"></a>
  <a href="https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712jp-1.jpg"><img src="https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712jp-1.jpg"></a>
</div>
</body></html>`

const SEARCH_HTML = `<div class="videos">
  <div class="video">
    <a href="./?v=javli7i3aqy" title="IPX-712 禁欲の果て"><div class="id">IPX-712</div><img src="/pics/thumb/ipx00712.jpg"></a>
  </div>
  <div class="video">
    <a href="./?v=other" title="IPX-712 ブルーレイディスク"><div class="id">IPX-712</div><img src="/pics/thumb/other.jpg"></a>
  </div>
</div>`

describe('JAVLIBRARY 详情解析', () => {
    const parsed = parseMovieDetail(DETAIL_HTML, 'https://www.javlibrary.com/cn/?v=javli7i3aqy', 'IPX-712')

    it('标题去掉番号前缀，信息面板字段完整', () => {
        expect(parsed?.title).toBe('禁欲の果て テスト')
        expect(parsed?.code).toBe('IPX-712')
        expect(parsed?.releaseDate).toBe('2021-08-13')
        expect(parsed?.runtime).toBe('180分钟')
        expect(parsed?.director).toBe('ZAMPA')
        expect(parsed?.maker).toBe('IDEA POCKET')
        expect(parsed?.studio).toBe('ティッシュ')
        expect(parsed?.series).toBe('禁欲の果て')
        expect(parsed?.plot).toBe('这是一段剧情简介。')
    })

    it('类别去重转简体，演员与头像解析', () => {
        expect(parsed?.genres).toEqual(['口交', '剧情'])
        expect(parsed?.actors).toEqual(['明里つむぎ', '演员乙'])
        expect(parsed?.actorAvatars).toEqual([
            { name: '明里つむぎ', avatarUrl: undefined },
            { name: '演员乙', avatarUrl: 'https://www.javlibrary.com/img/actor2.jpg' }
        ])
    })

    it('封面与预览图补全为绝对地址并去重', () => {
        expect(parsed?.fanartUrl).toBe('https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712pl.jpg')
        expect(parsed?.gallery).toEqual([
            'https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712jp-1.jpg',
            'https://pics.dmm.co.jp/mono/movie/adult/ipx00712/ipx00712jp-2.jpg'
        ])
    })
})

describe('JAVLIBRARY 搜索解析', () => {
    it('从 .videos 卡片按番号匹配，跳过蓝光版', () => {
        const card = parseSearchResults(SEARCH_HTML, 'https://www.javlibrary.com/cn', 'ipx712')
        expect(card?.href).toBe('https://www.javlibrary.com/cn/?v=javli7i3aqy')
        expect(card?.code).toBe('IPX-712')
        expect(card?.poster).toBe('https://www.javlibrary.com/pics/thumb/ipx00712.jpg')
        expect(parseSearchResults(SEARCH_HTML, 'https://www.javlibrary.com/cn', 'ABC-123')).toBeNull()
    })

    it('搜索地址自动补 /cn 语言目录', () => {
        expect(buildSearchUrl('IPX-712', 'https://www.javlibrary.com')).toBe('https://www.javlibrary.com/cn/vl_searchbyid.php?keyword=IPX-712')
        expect(buildSearchUrl('IPX-712', 'https://www.javlibrary.com/tw/')).toBe('https://www.javlibrary.com/tw/vl_searchbyid.php?keyword=IPX-712')
    })
})

describe('JAVLIBRARY 请求层', () => {
    it('Cookie 合并与站点地址规范化', () => {
        globalState.scrapeSettings.javlibraryCookie = ''
        expect(withJavlibraryCookie({ 'user-agent': 'UA' })).toEqual({ 'user-agent': 'UA' })
        globalState.scrapeSettings.javlibraryCookie = 'cf_clearance=abc; session=xyz'
        expect(withJavlibraryCookie({ 'user-agent': 'UA' }).cookie).toBe('cf_clearance=abc; session=xyz')
        expect(withJavlibraryCookie({ cookie: 'explicit' }).cookie).toBe('explicit')
        globalState.scrapeSettings.javlibraryCookie = ''
        expect(normalizeJavlibSite('https://www.javlibrary.com')).toBe('https://www.javlibrary.com/cn')
        expect(normalizeJavlibSite('https://www.javlibrary.com/tw/')).toBe('https://www.javlibrary.com/tw')
    })

    it('识别 Cloudflare 挑战页', () => {
        expect(isChallengePage('<title>Just a moment...</title>')).toBe(true)
        expect(isChallengePage('<div id="video_jacket_img"></div>')).toBe(false)
    })
})
