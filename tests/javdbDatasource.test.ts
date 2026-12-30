/** JAVDB 数据源：最新页面结构解析、Cookie 合并与登录 Cookie jar 解析（全部离线）。 */
import { describe, expect, it } from 'bun:test'
import { globalState } from '../server/libs/globalState.ts'
import { parseSearchResults } from '../server/service/datasources/JAVDB/search.ts'
import { parseMovieDetail } from '../server/service/datasources/JAVDB/fetchInfo.ts'
import { isChallengePage, isLoginPage, normalizeJavdbSite, withJavdbCookie } from '../server/service/datasources/JAVDB/http.ts'
import { cookieHeaderFromJar } from '../server/service/datasources/JAVDB/auth.ts'

const SEARCH_HTML = `
<div class="movie-list h cols-4 vcols-8">
  <div class="item">
    <a href="/v/Rgr44" class="box" title="禁欲の果て、汗と絶頂汁まみれで交わりまくった3日間 明里つむぎ">
      <div class="cover"><img src="https://c0.jdbstatic.com/covers/rg/Rgr44.jpg" /></div>
      <div class="video-title"><strong>IPX-712</strong> 禁欲の果て、汗と絶頂汁まみれで交わりまくった3日間 明里つむぎ</div>
      <div class="score"><span class="value">4.41分, 由1645人評價</span></div>
      <div class="meta">2021-08-13</div>
    </a>
  </div>
  <div class="item">
    <a href="/v/zy9yE" class="box" title="别部">
      <div class="cover"><img src="https://c0.jdbstatic.com/covers/zy/zy9yE.jpg" /></div>
      <div class="video-title"><strong>IPX-718</strong> 别部</div>
      <div class="score"><span class="value">4.31分, 由741人評價</span></div>
      <div class="meta">2021-09-14</div>
    </a>
  </div>
</div>
`

const DETAIL_HTML = `
<div class="video-detail">
  <h2 class="title is-4">
    <strong>IPX-712 </strong>
    <strong class="current-title">禁欲の果て、汗と絶頂汁まみれで交わりまくった3日間 明里つむぎ</strong>
  </h2>
  <div class="column column-video-cover">
    <img class="video-cover" src="https://c0.jdbstatic.com/covers/rg/Rgr44.jpg" />
  </div>
  <nav class="panel movie-panel-info">
    <div class="panel-block first-block">
      <strong>番號:</strong><span class="value"><a href="/video_codes/IPX">IPX</a>-712</span>
    </div>
    <div class="panel-block"><strong>日期:</strong><span class="value">2021-08-13</span></div>
    <div class="panel-block"><strong>時長:</strong><span class="value">180 分鍾</span></div>
    <div class="panel-block"><strong>導演:</strong><span class="value"><a href="/directors/En9">ZAMPA</a></span></div>
    <div class="panel-block"><strong>片商:</strong><span class="value"><a href="/makers/ZXX">IDEA POCKET</a></span></div>
    <div class="panel-block"><strong>系列:</strong><span class="value"><a href="/series/yW2d">禁欲の果て</a></span></div>
    <div class="panel-block"><strong>評分:</strong><span class="value"><span class="score-stars"></span>4.41分, 由1645人評價</span></div>
    <div class="panel-block">
      <strong>類別:</strong>
      <span class="value"><a href="/tags?c1=23">淫亂真實</a>, <a href="/tags?c7=28">單體作品</a>, <a href="/tags?c5=72">口交</a></span>
    </div>
    <div class="panel-block">
      <strong>演員:</strong>
      <span class="value"><a class="actor-female" href="/actors/M4Q7">明里つむぎ</a>, <a href="/actors/0R5q7">片山邦生</a></span>
    </div>
  </nav>
</div>
<div class="tile-images preview-images">
  <a class="tile-item" href="https://c0.jdbstatic.com/samples/rg/Rgr44_l_0.jpg"><img src="https://c0.jdbstatic.com/samples/rg/Rgr44_s_0.jpg" /></a>
  <a class="tile-item" href="https://c0.jdbstatic.com/samples/rg/Rgr44_l_1.jpg"><img src="https://c0.jdbstatic.com/samples/rg/Rgr44_s_1.jpg" /></a>
  <a class="tile-item" href="https://c0.jdbstatic.com/samples/rg/Rgr44_l_0.jpg"><img src="https://c0.jdbstatic.com/samples/rg/Rgr44_s_0.jpg" /></a>
  <a class="tile-item" href="/v/other" title="相关推荐"><img src="https://c0.jdbstatic.com/covers/other.jpg" /></a>
</div>
`

describe('JAVDB 搜索页解析', () => {
    it('按番号精确匹配结果卡片，并解析标题/日期/评分/封面兜底', () => {
        const card = parseSearchResults(SEARCH_HTML, 'https://javdb.com', 'ipx712')
        expect(card?.href).toBe('https://javdb.com/v/Rgr44')
        expect(card?.code).toBe('IPX-712')
        expect(card?.title).toContain('禁欲の果て')
        expect(card?.releaseDate).toBe('2021-08-13')
        expect(card?.score).toBe('4.41')
        expect(card?.cover).toBe('https://c0.jdbstatic.com/covers/rg/Rgr44.jpg')
    })

    it('多个结果且番号不匹配时不乱选；没有结果返回 null', () => {
        expect(parseSearchResults(SEARCH_HTML, 'https://javdb.com', 'ABC-999')).toBeNull()
        expect(parseSearchResults('<div>沒有您要的結果</div>', 'https://javdb.com', 'IPX-712')).toBeNull()
    })
})

describe('JAVDB 详情页解析', () => {
    const parsed = parseMovieDetail(DETAIL_HTML, 'https://javdb.com/v/Rgr44', 'IPX-712')

    it('标题去掉番号前缀并转简体，信息面板字段完整', () => {
        expect(parsed?.title).toContain('禁欲の果て')
        expect(parsed?.code).toBe('IPX-712')
        expect(parsed?.releaseDate).toBe('2021-08-13')
        expect(parsed?.runtime).toBe('180 分钟')
        expect(parsed?.director).toBe('ZAMPA')
        expect(parsed?.studio).toBe('IDEA POCKET')
        expect(parsed?.series).toBe('禁欲の果て')
        expect(parsed?.score).toBe('4.41')
    })

    it('只收女优并生成头像地址，类别去重转简体', () => {
        expect(parsed?.actors).toEqual(['明里つむぎ'])
        expect(parsed?.actorAvatars?.[0]).toEqual({
            name: '明里つむぎ',
            avatarUrl: 'https://c0.jdbstatic.com/avatars/m4/M4Q7.jpg'
        })
        expect(parsed?.genres).toEqual(['淫乱真实', '单体作品', '口交'])
    })

    it('背景图与剧照取大图、去重并排除相关推荐链接', () => {
        expect(parsed?.fanartUrl).toBe('https://c0.jdbstatic.com/covers/rg/Rgr44.jpg')
        expect(parsed?.gallery).toEqual([
            'https://c0.jdbstatic.com/samples/rg/Rgr44_l_0.jpg',
            'https://c0.jdbstatic.com/samples/rg/Rgr44_l_1.jpg'
        ])
    })
})

describe('JAVDB 请求层', () => {
    it('Cookie 合并：空值不加头、调用方已有 Cookie 不覆盖', () => {
        globalState.scrapeSettings.javdbCookie = ''
        expect(withJavdbCookie({ 'user-agent': 'UA' })).toEqual({ 'user-agent': 'UA' })
        globalState.scrapeSettings.javdbCookie = '  _jdb_session=abc; locale=zh  '
        expect(withJavdbCookie({ 'user-agent': 'UA' }).cookie).toBe('_jdb_session=abc; locale=zh')
        expect(withJavdbCookie({ cookie: 'explicit' }).cookie).toBe('explicit')
        globalState.scrapeSettings.javdbCookie = ''
    })

    it('识别 Cloudflare 挑战页与登录页', () => {
        expect(isChallengePage('<title>Just a moment...</title>')).toBe(true)
        expect(isChallengePage('<div id="cf-challenge"></div>')).toBe(true)
        expect(isChallengePage('<div class="video-detail"></div>')).toBe(false)
        expect(isLoginPage('<div data-auth-page-value="true"></div>')).toBe(true)
        expect(isLoginPage('<title> 登入 | JavDB 成人影片數據庫 </title>')).toBe(true)
        // 接口直接返回未登录 JSON（未带 Cookie 时搜索/详情会返回 401）
        expect(isLoginPage('{"ok":false,"login_required":true}')).toBe(true)
        // 普通页面也内嵌隐藏登录弹窗，不能误判成登录页
        expect(isLoginPage('<div data-auth-page-value="false"></div><form action="/auth/signin"></form>')).toBe(false)
        expect(isLoginPage('<div class="video-detail"></div>')).toBe(false)
    })

    it('站点地址规范化', () => {
        expect(normalizeJavdbSite('https://www.javdb.com/')).toBe('https://javdb.com')
        expect(normalizeJavdbSite('https://javdb.com///')).toBe('https://javdb.com')
        expect(normalizeJavdbSite('')).toBe('https://javdb.com')
    })

    it('curl cookie jar 转成 Cookie 请求头（含 HttpOnly 前缀）', () => {
        const jar = [
            '# Netscape HTTP Cookie File',
            '#HttpOnly_javdb.com\tFALSE\t/\tTRUE\t1799827630\t_jdb_session\tabc%2Bdef',
            'javdb.com\tFALSE\t/\tFALSE\t1833091620\tlocale\tzh',
            ''
        ].join('\n')
        expect(cookieHeaderFromJar(jar)).toBe('_jdb_session=abc%2Bdef; locale=zh')
    })
})
