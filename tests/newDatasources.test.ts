/** 新接入数据源（GGJAV / 7MMTV / AIRAVMN）解析与搜索地址单测（离線夹，不连站点）。 */
import { describe, expect, it } from 'bun:test'
import { buildSearchUrl as ggSearchUrl, parseSearchResults as ggSearch } from '../server/service/datasources/GGJAV/search.ts'
import { parseMovieDetail as ggDetail } from '../server/service/datasources/GGJAV/fetchInfo.ts'
import { buildSearchUrl as mmSearchUrl, parseSearchResults as mmSearch } from '../server/service/datasources/7MMTV/search.ts'
import { parseMovieDetail as mmDetail } from '../server/service/datasources/7MMTV/fetchInfo.ts'
import { buildSearchUrl as aiSearchUrl, parseSearchResults as aiSearch } from '../server/service/datasources/AIRAVMN/search.ts'
import { parseMovieDetail as aiDetail } from '../server/service/datasources/AIRAVMN/fetchInfo.ts'
import { buildSearchUrl as jmSearchUrl, parseSearchResults as jmSearch } from '../server/service/datasources/JAVMENU/search.ts'
import { parseMovieDetail as jmDetail } from '../server/service/datasources/JAVMENU/fetchInfo.ts'
import { normalizeJavmenuSite } from '../server/service/datasources/JAVMENU/http.ts'
import { dataSourceRegistry, availableSources } from '../server/service/datasources/registry.ts'

const GG_SEARCH = `<div class="item">
  <a class="item_thumb" href="/main/video?id=40030">
    <img class="item_image" src="https://cdn-1.ggjav.com/media/video/small_40030.jpg" alt="SSNI-355 标题">
  </a>
  <div class="item_title"><a class="gray_a" href="/main/video?id=40030">[中文字幕]SSNI-355 标题</a></div>
</div>`

const GG_DETAIL = `<h2 class="title_text">[中文字幕]SSNI-355 标题</h2>
<div class="video_cover"><img src="https://cdn-1.ggjav.com/media/video/large_40030.jpg"></div>
<div class="video_meta">
  <div class="meta_block"><div class="meta_label">番號：</div><div class="video_number">SSNI-355</div></div>
  <div class="meta_block"><div class="meta_label">類別：</div><div class="ctg_list">
    <a class="ctg_tag ctg_tag_primary" href="/main/censored">有碼</a>
    <a class="ctg_tag" href="/main/ctg?ctgs=美少女">美少女</a>
    <a class="ctg_tag" href="/main/ctg?ctgs=高畫質">高畫質</a>
  </div></div>
  <div class="meta_block"><div class="meta_label">女優：</div>
    <div class="model"><a href="/main/model?name=小島南"><img src="https://cdn-1.ggjav.com/media/model/55.jpg"></a><a class="gray_a"><div class="model_name">小島南</div></a></div>
  </div>
  <div class="meta_block"><div class="meta_label">簡介：</div><div class="video_desc">這是一段劇情簡介。</div></div>
</div>
<div class="previews">
  <div><img src="https://cdn-1.ggjav.com/media/preview/40030_0.jpg"></div>
  <div><img src="https://cdn-1.ggjav.com/media/preview/40030_1.jpg"></div>
</div>`

const MM_SEARCH = `<div class="col-item">
  <div class="video">
    <figure class="video-preview"><a href="https://7mmtv.sx/zh/reducing-mosaic_content/36508/SNIS-803.html">
      <img data-src="https://n3.1024cdn.sx/censored/m/150468_SNIS-803.jpg" alt="SNIS-803 标题">
    </a></figure>
    <h3 class="video-title"><a href="https://7mmtv.sx/zh/reducing-mosaic_content/36508/SNIS-803.html">[無碼破解]SNIS-803 标题</a></h3>
    <div class="video-info"><div class="row"><div class="col-auto"><span class="small text-muted"> 2024-09-01 </span></div></div></div>
  </div>
</div>
<div class="col-item">
  <div class="video">
    <figure class="video-preview"><a href="https://7mmtv.sx/zh/censored_content/39334/SNIS-803.html">
      <img data-src="https://n3.1025cdn.sx/censored/m/150468_SNIS-803.jpg" alt="SNIS-803 标题">
    </a></figure>
    <h3 class="video-title"><a href="https://7mmtv.sx/zh/censored_content/39334/SNIS-803.html">SNIS-803 标题</a></h3>
    <div class="video-info"><div class="row"><div class="col-auto"><span class="small text-muted"> 2016-12-17 </span></div></div></div>
  </div>
</div>`

const MM_DETAIL = `<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "VideoObject",
  "name": "[無碼破解]SSNI-355 标题",
  "image": "https://n3.1026cdn.sx/censored/b/199723_SSNI-355.jpg",
  "uploadDate": "2024-10-05T23:37:17+01:00",
  "identifier": "SSNI-355",
  "actor": [{"@type": "Person", "name": "坂道美琉"}, {"@type": "Person", "name": "小島南"}],
  "genre": ["高畫質", "美少女"],
  "director": {"@type": "Person", "name": "ZAMPA"},
  "productionCompany": {"@type": "Organization", "name": "エスワン"},
  "publisher": {"@type": "Organization", "name": "S1 NO.1 STYLE"}
}
</script>
<span id="fullvideo_showallcg"><img class="lazyload" data-src="https://pics.dmm.co.jp/digital/video/ssni00355/ssni00355jp-1.jpg"><img class="lazyload" data-src="https://pics.dmm.co.jp/digital/video/ssni00355/ssni00355jp-2.jpg"></span>
<script language="javascript">fullvideo_showallcg_arr=new Array(); fullvideo_showallcg_arr[2]='https://pics.dmm.co.jp/digital/video/ssni00355/ssni00355jp-3.jpg';fullvideo_showallcg_arr[3]='https://pics.dmm.co.jp/digital/video/ssni00355/ssni00355jp-4.jpg';</script>`

const AI_SEARCH = `<div class="col oneVideo">
  <div class="card h-100">
    <div class="oneVideo-top"><a href="/video?hid=157619">
      <img src="https://airav.io/storage/cover/big/157619.jpg" class="card-img-top">
    </a></div>
    <div class="oneVideo-body"><h5>SSNI-355 标题</h5></div>
  </div>
</div>`

const AI_DETAIL = `<div class="video-title"><h1>SSNI-355 标题</h1></div>
<div class="video-item"><div class="me-4">2018-11-19 00:00:00</div></div>
<div class="video-info">
  <p class="my-3">這是劇情簡介。</p>
  <div class="info-list"><ul class="list-group">
    <li class="my-2">番號：<span>SSNI-355</span></li>
    <li class="my-2">女優：<a href="/actor?id=1">架乃由羅</a><a href="/actor?id=2">小島南</a></li>
    <li class="my-2">標籤：<a href="/tag?tid=1">亂交</a><a href="/tag?tid=2">美少女</a></li>
    <li class="my-2">廠商：<a href="/tag?fid=30">エスワン</a></li>
    <li class="my-2">系列：<a href="/tag?sid=4310">系列A</a></li>
  </ul></div>
</div>`

describe('GGJAV 数据源', () => {
    it('搜索地址与搜索结果', () => {
        expect(ggSearchUrl('SSNI-355', 'https://ggjav.com/')).toBe('https://ggjav.com/main/search?string=SSNI-355')
        const card = ggSearch(GG_SEARCH, 'https://ggjav.com', 'SSNI-355')
        expect(card?.href).toBe('https://ggjav.com/main/video?id=40030')
        expect(card?.code).toBe('SSNI-355')
        expect(card?.title).toBe('SSNI-355 标题')
        expect(card?.image).toBe('https://cdn-1.ggjav.com/media/video/small_40030.jpg')
    })

    it('详情解析标题、番号、类别、女优头像、简介与预览图', () => {
        const parsed = ggDetail(GG_DETAIL, 'https://ggjav.com/main/video?id=40030', 'SSNI-355')
        expect(parsed?.title).toBe('标题')
        expect(parsed?.code).toBe('SSNI-355')
        expect(parsed?.genres).toEqual(['美少女', '高画质'])
        expect(parsed?.actors).toEqual(['小岛南'])
        expect(parsed?.actorAvatars?.[0].avatarUrl).toBe('https://cdn-1.ggjav.com/media/model/55.jpg')
        expect(parsed?.plot).toBe('这是一段剧情简介。')
        expect(parsed?.gallery).toHaveLength(2)
        expect(parsed?.fanartUrl).toBe('https://cdn-1.ggjav.com/media/video/large_40030.jpg')
    })
})

describe('7MMTV 数据源', () => {
    it('搜索地址与按 URL 番号匹配结果', () => {
        expect(mmSearchUrl('SSNI-355', 'https://7mmtv.sx')).toBe(
            'https://7mmtv.sx/zh/searchform_search/all/index.html?search_keyword=SSNI-355&search_type=searchall&op=search'
        )
        const card = mmSearch(MM_SEARCH, 'https://7mmtv.sx/zh', 'SNIS-803')
        // 同番号同时有无码破解（2024）与原版（2016）时优先原版，避免把二次发布日当发行日
        expect(card?.href).toBe('https://7mmtv.sx/zh/censored_content/39334/SNIS-803.html')
        expect(card?.code).toBe('SNIS-803')
        expect(card?.title).toBe('SNIS-803 标题')
        // 原版条目日期才采作发行日；无码破解 / 中字条目的日期不采用
        expect(card?.releaseDate).toBe('2016-12-17')
    })

    it('详情解析 JSON-LD 标题、演员、类别、导演、厂商与发行商', () => {
        const parsed = mmDetail(MM_DETAIL, 'https://7mmtv.sx/zh/censored_content/37164/SSNI-355.html', 'SSNI-355')
        expect(parsed?.title).toBe('标题')
        expect(parsed?.code).toBe('SSNI-355')
        expect(parsed?.releaseDate).toBe('2024-10-05')
        // 无码破解 / 中字页的 uploadDate 是二次发布日，不作为发行日
        const derived = mmDetail(MM_DETAIL, 'https://7mmtv.sx/zh/reducing-mosaic_content/38238/SSNI-355.html', 'SSNI-355')
        expect(derived?.releaseDate).toBeUndefined()
        expect(parsed?.actors).toEqual(['坂道美琉', '小岛南'])
        expect(parsed?.genres).toEqual(['高画质', '美少女'])
        expect(parsed?.director).toBe('ZAMPA')
        expect(parsed?.maker).toBe('エスワン')
        expect(parsed?.studio).toBe('S1 NO.1 STYLE')
        expect(parsed?.fanartUrl).toBe('https://n3.1026cdn.sx/censored/b/199723_SSNI-355.jpg')
        expect(parsed?.gallery).toEqual([
            'https://pics.dmm.co.jp/digital/video/ssni00355/ssni00355jp-1.jpg',
            'https://pics.dmm.co.jp/digital/video/ssni00355/ssni00355jp-2.jpg',
            'https://pics.dmm.co.jp/digital/video/ssni00355/ssni00355jp-3.jpg',
            'https://pics.dmm.co.jp/digital/video/ssni00355/ssni00355jp-4.jpg'
        ])
    })
})

describe('AIRAVMN 数据源', () => {
    it('搜索地址与搜索结果', () => {
        expect(aiSearchUrl('SSNI-355', 'https://airavmn.com/')).toBe('https://airavmn.com/search_result?kw=SSNI-355')
        const card = aiSearch(AI_SEARCH, 'https://airavmn.com', 'SSNI-355')
        expect(card?.href).toBe('https://airavmn.com/video?hid=157619')
        expect(card?.code).toBe('SSNI-355')
        expect(card?.title).toContain('SSNI-355')
    })

    it('详情解析标题、番号、日期、简介、女优、标签、厂商与系列', () => {
        const parsed = aiDetail(AI_DETAIL, 'https://airavmn.com/video?hid=157619', 'SSNI-355')
        expect(parsed?.title).toBe('标题')
        expect(parsed?.code).toBe('SSNI-355')
        expect(parsed?.releaseDate).toBe('2018-11-19')
        expect(parsed?.plot).toBe('这是剧情简介。')
        expect(parsed?.actors).toEqual(['架乃由罗', '小岛南'])
        expect(parsed?.genres).toEqual(['乱交', '美少女'])
        expect(parsed?.maker).toBe('エスワン')
        expect(parsed?.series).toBe('系列A')
    })
})

const JM_SEARCH = `<div class="category-page video-list-item col-6">
  <div class="card my-1">
    <a href="https://javmenu.com/zh/FSDSS-377">
      <img class="card-img-top lazyload" src="loading.gif" data-src="https://fmtu.sl2025p.com/upload/vod/a.jpg" alt="FSDSS-377">
    </a>
    <div class="card-body video-card__body">
      <a href="https://javmenu.com/zh/FSDSS-377">
        <div class="video-card__meta">
          <h5 class="card-title text-dark">FSDSS-377</h5>
          <time datetime="2026-09-26">2026-09-26</time>
        </div>
        <p class="card-text text-primary" title="FSDSS-377 标题">FSDSS-377 标题</p>
      </a>
    </div>
  </div>
</div>`

const JM_DETAIL = `<html><head>
<meta name="description" content="影片番号为FSDSS-377，影片名是FSDSS-377 标题，发佈日期为2026-09-26，主演女优是吉高宁宁、平田司，影片时长115分钟，由拍摄的作品，主题为女上位、荡妇。">
<meta property="og:image" content="https://fmtu.sl2025p.com/upload/vod/a.jpg">
</head><body>
<h1><strong>FSDSS-377 标题 免费AV在线看</strong></h1>
<div class="left-wrapper"><div class="card-body">
  <div class="code">番号: <a href="/zh/code/FSDSS">FSDSS</a><span>-377</span></div>
  <div class="d-flex mt-1"><span>发佈于: </span><span>2026-09-26</span></div>
  <div class="d-flex mt-1"><span>时长: </span><span>115分钟</span></div>
  <div class="director d-flex"><span>导演: </span><a href="/zh/censored/director/9381"><span>ストロベリー豆蔵</span></a></div>
  <div class="d-flex mt-1"><span>类别: </span><div><a class="genre" href="/zh/censored/genre/37">女上位</a> / <a class="genre" href="/zh/censored/genre/48">荡妇</a></div></div>
  <div class="d-flex mt-1"><span>女优: </span><div><a class="actress" href="/zh/actor/1">吉高宁宁</a> / <a class="actress" href="/zh/actor/2">平田司</a></div></div>
</div></div>
<a class="tile-item" href="https://c0.jdbstatic.com/samples/za/ZaMv7_l_0.jpg"><img></a>
<a class="tile-item" href="https://c0.jdbstatic.com/samples/za/ZaMv7_l_1.jpg"><img></a>
</body></html>`

describe('JAVMENU 数据源', () => {
    it('搜索地址、语言目录与搜索结果（不输出发行日）', () => {
        expect(normalizeJavmenuSite('https://javmenu.com')).toBe('https://javmenu.com/zh')
        expect(jmSearchUrl('FSDSS-377', 'https://javmenu.com/zh')).toBe('https://javmenu.com/zh/search?wd=FSDSS-377')
        const card = jmSearch(JM_SEARCH, 'https://javmenu.com/zh', 'FSDSS-377')
        expect(card?.href).toBe('https://javmenu.com/zh/FSDSS-377')
        expect(card?.code).toBe('FSDSS-377')
        expect(card?.image).toBe('https://fmtu.sl2025p.com/upload/vod/a.jpg')
        expect((card as unknown as { releaseDate?: string }).releaseDate).toBeUndefined()
    })

    it('详情解析标题、番号、时长、导演、类别、演员与预览图（不取发行日）', () => {
        const parsed = jmDetail(JM_DETAIL, 'https://javmenu.com/zh/FSDSS-377', 'FSDSS-377')
        expect(parsed?.title).toBe('标题')
        expect(parsed?.code).toBe('FSDSS-377')
        expect(parsed?.releaseDate).toBeUndefined()
        expect(parsed?.runtime).toBe('115分钟')
        expect(parsed?.director).toBe('ストロベリー豆蔵')
        expect(parsed?.genres).toEqual(['女上位', '荡妇'])
        expect(parsed?.actors).toEqual(['吉高宁宁', '平田司'])
        expect(parsed?.fanartUrl).toBe('https://fmtu.sl2025p.com/upload/vod/a.jpg')
        expect(parsed?.gallery).toEqual([
            'https://c0.jdbstatic.com/samples/za/ZaMv7_l_0.jpg',
            'https://c0.jdbstatic.com/samples/za/ZaMv7_l_1.jpg'
        ])
    })
})

describe('数据源注册表', () => {
    it('三个新源已注册且有码 / 无码可用列表都包含', () => {
        expect(dataSourceRegistry.GGJAV).toBeTruthy()
        expect(dataSourceRegistry['7MMTV']).toBeTruthy()
        expect(dataSourceRegistry.AIRAVMN).toBeTruthy()
        expect(dataSourceRegistry.JAVMENU).toBeTruthy()
        expect(availableSources(false)).toEqual(expect.arrayContaining(['GGJAV', '7MMTV', 'AIRAVMN', 'JAVMENU']))
        expect(availableSources(true)).toEqual(expect.arrayContaining(['GGJAV', '7MMTV', 'AIRAVMN', 'JAVMENU']))
    })
})
