/** JavRate 演员资料解析：搜索结果挑选 + 详情页字段提取（离线 HTML 夹具，不连站点）。 */
import { describe, expect, it } from 'bun:test'
import { actorSearchUrl, parseActorDetail, parseActorSearch, pickActorHit } from '../server/service/datasources/JAVRATE/actor.ts'

const SITE = 'https://www.javrate.com'

/** 搜索结果页：卡片是主体，另外混一条「推荐」链接，不该被收进来 */
const searchHtml = `
<section class="actor-grid">
    <div class="actor-card">
        <a href="/actor/detail/93acd093.html" title="森澤佳奈" data-actress-name="森澤佳奈" class="actress-card-link">
            <div class="thumb"><img alt="森澤佳奈"></div>
        </a>
    </div>
    <div class="actor-card">
        <a href="/actor/detail/7e44799c.html" title="森沢かな" data-actress-name="森沢かな" class="actress-card-link"></a>
    </div>
    <div class="actor-card">
        <a href="https://www.javrate.com/actor/detail/6d3a2248.html" title="明里つむぎ" data-actress-name="明里つむぎ" class="actress-card-link"></a>
    </div>
</section>
<aside class="recommend"><a href="/actor/detail/xxxx.html" title="推荐演员">推荐演员</a></aside>
`

/** 详情页：JSON-LD + 资料行 + 特征标签 + 简介块 */
const detailHtml = `
<script type="application/ld+json">
{
  "@type": "Person",
  "name": "森澤佳奈",
  "alternateName": ["Asakura Ayana", "Kana Morisawa", "森澤佳奈"],
  "image": ["https://picture.example/a_s.webp", "https://picture.example/a.webp"],
  "birthDate": "1992-05-09",
  "height": "160 cm",
  "description": "森澤佳奈，日本女優，曾以多個名義演出。",
  "additionalProperty": [
    { "name": "身長", "value": "160" },
    { "name": "胸圍", "value": "85" },
    { "name": "罩杯", "value": "E" },
    { "name": "臀圍", "value": "88" },
    { "name": "腰圍", "value": "60" }
  ]
}
</script>
<div class="actor-header">
    <a href="/actor/detail/93acd093.html" title="森澤佳奈 資訊" class="actor-header-cover-link">
        <img class="img-fluid actor-header-cover" width="500" height="700" src="https://picture.example/portrait_thumbnail.webp" alt="封面照片">
    </a>
</div>
<article class="row actor-info-box">
    <div class="row gx-3 align-items-center col-12">
        <div class="col-3"><h3 class="mb-0">生日:</h3></div>
        <div class="col-9"><h4 class="mb-0">1992年5月9日</h4><span class="age">34歲</span></div>
    </div>
    <div class="row gx-3 align-items-center col-12">
        <div class="col-3"><h3>星座:</h3></div>
        <div class="col-9"><h4>金牛座</h4></div>
    </div>
    <div class="row gx-3 align-items-center col-12">
        <div class="col-3"><h3>身長:</h3></div>
        <div class="col-9"><h4>160cm</h4></div>
    </div>
    <div class="row gx-3 align-items-center col-12">
        <div class="col-3"><h3>三圍:</h3></div>
        <div class="col-9"><h4>胸 85  腰 60  臀 88</h4></div>
    </div>
    <div class="row gx-3 align-items-center col-12">
        <div class="col-3"><h3>罩杯:</h3></div>
        <div class="col-9"><h4>E</h4></div>
    </div>
    <div class="row gx-3 align-items-center col-12">
        <div class="col-auto"><h3>特徵:</h3></div>
        <div class="keyword-container">
            <h4>
                <a class="actor-keyword-link" href="/keywords/actor/x">美人</a>
                <a class="actor-keyword-link" href="/keywords/actor/y">美乳</a>
                <a class="actor-keyword-link" href="/keywords/actor/z">美人</a>
            </h4>
        </div>
    </div>
</article>
<div class="actor-description-toggle">這段是頁面上的備用簡介。</div>
`

describe('parseActorSearch', () => {
    it('只收演员卡片，补全绝对地址并去重', () => {
        const hits = parseActorSearch(searchHtml, SITE)
        expect(hits.map((hit) => hit.url)).toEqual([
            `${SITE}/actor/detail/93acd093.html`,
            `${SITE}/actor/detail/7e44799c.html`,
            `${SITE}/actor/detail/6d3a2248.html`
        ])
        expect(hits[0].name).toBe('森澤佳奈')
        // 推荐位的链接不该混进来
        expect(hits.some((hit) => hit.url.includes('xxxx'))).toBe(false)
    })

    it('结果页没有卡片时退回所有演员链接（结构改版兜底）', () => {
        const hits = parseActorSearch('<div><a href="/actor/detail/only.html" title="某人">某人</a></div>', SITE)
        expect(hits).toHaveLength(1)
        expect(hits[0].url).toBe(`${SITE}/actor/detail/only.html`)
    })
})

describe('pickActorHit', () => {
    const hits = parseActorSearch(searchHtml, SITE)

    it('简体主名能对上繁体结果（含别名时的第二个结果）', () => {
        expect(pickActorHit(hits, ['森泽佳奈'])?.url).toBe(`${SITE}/actor/detail/93acd093.html`)
        expect(pickActorHit(hits, ['森沢かな'])?.url).toBe(`${SITE}/actor/detail/7e44799c.html`)
    })

    it('用别名也能命中', () => {
        expect(pickActorHit(hits, ['明里つむぎ'])?.url).toBe(`${SITE}/actor/detail/6d3a2248.html`)
    })

    it('只有一个结果时直接用它，多个结果又都不匹配时返回 null', () => {
        expect(pickActorHit([hits[0]], ['完全不同的名字'])?.url).toBe(hits[0].url)
        expect(pickActorHit(hits, ['完全不同的名字'])).toBeNull()
    })
})

describe('parseActorDetail', () => {
    it('JSON-LD 优先：名字转简体、别名去重、生日/身高/三围/罩杯齐全', () => {
        const profile = parseActorDetail(detailHtml, `${SITE}/actor/detail/93acd093.html`, '森泽佳奈')
        expect(profile).not.toBeNull()
        expect(profile?.name).toBe('森泽佳奈')
        expect(profile?.aliases).toContain('Asakura Ayana')
        expect(profile?.aliases).toContain('Kana Morisawa')
        // 自我别名要被去掉
        expect(profile?.aliases).not.toContain('森泽佳奈')
        expect(profile?.birthday).toBe('1992-05-09')
        expect(profile?.height).toBe(160)
        expect(profile?.cup).toBe('E')
        expect(profile?.bust).toBe(85)
        expect(profile?.waist).toBe(60)
        expect(profile?.hips).toBe(88)
        // 头像取封面人像（并把 _thumbnail 升级成同图的 _s），不取 JSON-LD 里的作品截图
        expect(profile?.avatarUrl).toBe('https://picture.example/portrait_s.webp')
    })

    it('星座 / 特征 / 简介来自页面结构（JSON-LD 里没有）', () => {
        const profile = parseActorDetail(detailHtml, `${SITE}/actor/detail/x.html`)
        expect(profile?.zodiac).toBe('金牛座')
        expect(profile?.feature).toEqual(['美人', '美乳'])
        expect(profile?.bio).toBe('森泽佳奈，日本女优，曾以多个名义演出。')
    })

    it('没有 JSON-LD 时退回资料行，中文生日归一成 ISO', () => {
        const html = detailHtml.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')
        const profile = parseActorDetail(html, `${SITE}/actor/detail/y.html`, '森澤佳奈')
        expect(profile?.birthday).toBe('1992-05-09')
        expect(profile?.zodiac).toBe('金牛座')
        expect(profile?.height).toBe(160)
        expect(profile?.bust).toBe(85)
        expect(profile?.waist).toBe(60)
        expect(profile?.hips).toBe(88)
        expect(profile?.feature).toEqual(['美人', '美乳'])
        expect(profile?.bio).toBe('这段是页面上的备用简介。')
    })

    it('页面没有封面人像时，才退回 JSON-LD 的 image', () => {
        const html = detailHtml.replace(/<div class="actor-header">[\s\S]*?<\/div>/, '')
        const profile = parseActorDetail(html, `${SITE}/actor/detail/w.html`, '森澤佳奈')
        expect(profile?.avatarUrl).toBe('https://picture.example/a_s.webp')
    })

    it('一条资料都解析不到时返回 null（多半是被换成了挑战页）', () => {
        expect(parseActorDetail('<html><body><h1>Just a moment...</h1></body></html>', `${SITE}/actor/detail/z.html`)).toBeNull()
    })
})

describe('actorSearchUrl', () => {
    it('走「女優」分类的搜索页，姓名整段编码、站点地址去掉尾斜杠', () => {
        expect(actorSearchUrl('森沢かな', 'https://www.javrate.com/')).toBe(`${SITE}/search/%E5%A5%B3%E5%84%AA/%E6%A3%AE%E6%B2%A2%E3%81%8B%E3%81%AA`)
        expect(actorSearchUrl('  Miru  ', SITE)).toBe(`${SITE}/search/%E5%A5%B3%E5%84%AA/Miru`)
        // 裸域会被 Cloudflare 拦，统一补 www
        expect(actorSearchUrl('結城のの', 'https://javrate.com/')).toBe(`${SITE}/search/%E5%A5%B3%E5%84%AA/%E7%B5%90%E5%9F%8E%E3%81%AE%E3%81%AE`)
    })
})
