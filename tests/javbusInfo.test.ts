/** JAVBUS 数据源：当前页面结构解析、搜索卡片与 Cookie 合并（全部离线）。 */
import { describe, expect, it } from 'bun:test'
import { globalState } from '../server/libs/globalState.ts'
import { parseSearchResults } from '../server/service/datasources/JAVBUS/search.ts'
import { parseMovieDetail } from '../server/service/datasources/JAVBUS/fetchInfo.ts'
import { isChallengePage, withJavbusCookie } from '../server/service/datasources/JAVBUS/http.ts'

const html = `<html><body>
<h3>ZMEN-050 テストタイトル</h3>
<a class="bigImage" href="/pics/cover/abcd_b.jpg"><img src="/pics/cover/abcd_b.jpg"></a>
<div class="col-md-3 info">
<p><span class="header">識別碼:</span> <span style="color:#CC0000;">ZMEN-050</span></p>
<p><span class="header">發行日期:</span> 2020-04-10</p>
<p><span class="header">長度:</span> 130分鐘</p>
<p><span class="header">導演:</span> <a href="/director/1">監督A</a></p>
<p><span class="header">製作商:</span> <a href="/studio/1">片商A</a></p>
<p><span class="header">發行商:</span> <a href="/label/1">廠牌A</a></p>
<p><span class="header">系列:</span> <a href="/series/1">系列A</a></p>
<p class="header">類別:<span id="genre-toggle"></span></p>
<p>
<span class="genre"><label><input type="checkbox" name="gr_sel"><a href="/genre/1y">其他戀物癖</a></label></span>
<span class="genre"><label><input type="checkbox" name="gr_sel"><a href="/genre/28">連褲襪</a></label></span>
<span class="genre"><button id="gr_btn" type="button" class="btn">多選提交</button></span>
</p>
<p class="star-show"><span class="header">演員</span>:<span id="star-toggle"></span></p>
<div class="star-name"><a href="/star/tzb">黒崎みか</a></div>
</div>
<div id="avatar-waterfall">
  <a class="avatar-box" href="https://www.javbus.com/star/qs6">
    <div class="photo-frame"><img src="/pics/actress/qs6_a.jpg" title="明里つむぎ"></div>
    <span>明里つむぎ</span>
  </a>
  <a class="avatar-box" href="https://www.javbus.com/star/none">
    <div class="photo-frame"><img src="/pics/actress/nowprinting.gif" title="无图"></div>
    <span>无图演员</span>
  </a>
</div>
<div id="sample-waterfall">
  <a class="sample-box" href="https://pics.dmm.co.jp/digital/video/zmen00050/zmen00050jp-1.jpg"><img src="/pics/sample/a_1.jpg"></a>
  <a class="sample-box" href="https://pics.dmm.co.jp/digital/video/zmen00050/zmen00050jp-2.jpg"><img src="/pics/sample/a_2.jpg"></a>
</div>
</body></html>`

const searchHtml = `<div id="waterfall"><div id="waterfall">
  <div class="item">
    <a class="movie-box" href="https://www.javbus.com/ZMEN-050" title="テストタイトル">
      <div class="photo-frame"><img src="/pics/thumb/abcd.jpg"></div>
      <div class="photo-info"><span>テストタイトル<date>ZMEN-050</date> / <date>2020-04-10</date></span></div>
    </a>
  </div>
  <div class="item">
    <a class="movie-box" href="https://www.javbus.com/OTHER-1" title="别的片">
      <div class="photo-frame"><img src="/pics/thumb/other.jpg"></div>
      <div class="photo-info"><span>别的片<date>OTHER-1</date> / <date>2020-05-01</date></span></div>
    </a>
  </div>
</div></div>`

describe('JAVBUS 搜索解析', () => {
    it('从 waterfall 卡片按番号匹配，补全绝对地址与封面', () => {
        const card = parseSearchResults(searchHtml, 'https://www.javbus.com', 'zmen050')
        expect(card?.href).toBe('https://www.javbus.com/ZMEN-050')
        expect(card?.code).toBe('ZMEN-050')
        expect(card?.releaseDate).toBe('2020-04-10')
        expect(card?.poster).toBe('https://www.javbus.com/pics/thumb/abcd.jpg')
        expect(parseSearchResults(searchHtml, 'https://www.javbus.com', 'NOPE-999')).toBeNull()
    })
})

describe('JAVBUS 详情解析', () => {
    const parsed = parseMovieDetail(html, 'https://www.javbus.com/ZMEN-050', 'ZMEN-050')

    it('标题 / 编号 / 日期 / 时长 / 制作商 / 发行商 / 系列 / 导演完整且转简体', () => {
        expect(parsed?.title).toBe('テストタイトル')
        expect(parsed?.code).toBe('ZMEN-050')
        expect(parsed?.releaseDate).toBe('2020-04-10')
        expect(parsed?.runtime).toBe('130分钟')
        expect(parsed?.director).toBe('监督A')
        expect(parsed?.maker).toBe('片商A')
        expect(parsed?.studio).toBe('厂牌A')
        expect(parsed?.series).toBe('系列A')
    })

    it('类别只取链接文字，跳过「多選提交」按钮', () => {
        expect(parsed?.genres).toEqual(['其他恋物癖', '连裤袜'])
    })

    it('演员头像从 #avatar-waterfall 解析，跳过 nowprinting 占位图', () => {
        expect(parsed?.actors).toEqual(['明里つむぎ', '无图演员'])
        expect(parsed?.actorAvatars).toEqual([
            { name: '明里つむぎ', avatarUrl: 'https://www.javbus.com/pics/actress/qs6_a.jpg' },
            { name: '无图演员', avatarUrl: undefined }
        ])
    })

    it('背景图与样品大图解析', () => {
        expect(parsed?.fanartUrl).toBe('https://www.javbus.com/pics/cover/abcd_b.jpg')
        expect(parsed?.gallery).toEqual([
            'https://pics.dmm.co.jp/digital/video/zmen00050/zmen00050jp-1.jpg',
            'https://pics.dmm.co.jp/digital/video/zmen00050/zmen00050jp-2.jpg'
        ])
    })
})

describe('JAVBUS 请求层', () => {
    it('Cookie 自动补 existmag=all，并合并设置里的 Cookie', () => {
        globalState.scrapeSettings.javbusCookie = ''
        expect(withJavbusCookie({ 'user-agent': 'UA' }).cookie).toBe('existmag=all')
        globalState.scrapeSettings.javbusCookie = 'PHPSESSID=abc'
        expect(withJavbusCookie({ 'user-agent': 'UA' }).cookie).toBe('PHPSESSID=abc; existmag=all')
        expect(withJavbusCookie({ cookie: 'existmag=all' }).cookie).toBe('existmag=all')
        globalState.scrapeSettings.javbusCookie = ''
    })

    it('识别 Cloudflare 挑战页', () => {
        expect(isChallengePage('<title>Just a moment...</title>')).toBe(true)
        expect(isChallengePage('<div class="movie-box"></div>')).toBe(false)
    })
})
