/** JAVBUS / JAVDB 演员资料解析（离线夹具，不连站点）。 */
import { describe, expect, it } from 'bun:test'
import {
    parseActorSearch as parseJavbusSearch,
    pickActorHit as pickJavbusHit,
    parseActorDetail as parseJavbusDetail,
    buildActorSearchUrl as buildJavbusSearchUrl
} from '../server/service/datasources/JAVBUS/actor.ts'
import {
    parseActorSearch as parseJavdbSearch,
    pickActorHit as pickJavdbHit,
    parseActorDetail as parseJavdbDetail,
    buildActorSearchUrl as buildJavdbSearchUrl
} from '../server/service/datasources/JAVDB/actor.ts'

const JAVBUS_SEARCH = `<div id="waterfall">
  <div class="item">
    <a class="avatar-box text-center" href="https://www.javbus.com/star/qs6">
      <div class="photo-frame"><img src="/pics/actress/qs6_a.jpg" title="明里つむぎ"></div>
      <div class="photo-info"><span class="mleft">明里つむぎ<button class="btn">有碼</button></span></div>
    </a>
  </div>
</div>`

const JAVBUS_DETAIL = `<div id="waterfall">
  <div class="item">
    <div class="avatar-box">
      <div class="photo-frame"><img src="/pics/actress/qs6_a.jpg" title="明里つむぎ"></div>
      <div class="photo-info">
        <span class="pb10">明里つむぎ</span>
        <p>生日: 1998-03-31</p>
        <p>年齡: 28</p>
        <p>身高: 155cm</p>
        <p>罩杯: B</p>
        <p>胸圍: 80cm</p>
        <p>腰圍: 58cm</p>
        <p>臀圍: 83cm</p>
        <p>出生地: 神奈川県</p>
        <p>愛好: ネットサーフィン</p>
      </div>
    </div>
  </div>
  <div class="item"><a class="movie-box" href="/ABC-123">作品</a></div>
</div>`

const JAVDB_SEARCH = `<div id="actors" class="actors">
  <div class="box actor-box">
    <a href="/actors/M4Q7" title="明裏紬, 明里つむぎ">
      <figure class="image"><img class="avatar" src="https://c0.jdbstatic.com/avatars/m4/M4Q7.jpg" /></figure>
      <strong>明裏紬</strong>
    </a>
  </div>
</div>`

const JAVDB_DETAIL = `<div class="column actor-avatar">
  <span class="avatar" style="background-image: url(https://c0.jdbstatic.com/avatars/m4/M4Q7.jpg)"></span>
</div>
<div class="column section-title">
  <h2 class="title is-4"><span class="actor-section-name">明裏紬, 明里つむぎ</span></h2>
</div>`

describe('JAVBUS 演员解析', () => {
    it('搜索地址与结果卡片', () => {
        expect(buildJavbusSearchUrl('明里つむぎ', 'https://www.javbus.com/')).toBe('https://www.javbus.com/searchstar/%E6%98%8E%E9%87%8C%E3%81%A4%E3%82%80%E3%81%8E')
        const hits = parseJavbusSearch(JAVBUS_SEARCH, 'https://www.javbus.com')
        expect(hits).toEqual([{ url: 'https://www.javbus.com/star/qs6', name: '明里つむぎ' }])
        expect(pickJavbusHit(hits, ['明里つむぎ'])?.url).toBe('https://www.javbus.com/star/qs6')
        expect(pickJavbusHit(hits, ['别人'])).toBe(hits[0])
    })

    it('详情解析生日 / 身高 / 罩杯 / 三围 / 出生地 / 爱好与头像', () => {
        const profile = parseJavbusDetail(JAVBUS_DETAIL, 'https://www.javbus.com/star/qs6', '明里つむぎ')
        expect(profile?.name).toBe('明里つむぎ')
        expect(profile?.birthday).toBe('1998-03-31')
        expect(profile?.height).toBe(155)
        expect(profile?.cup).toBe('B')
        expect(profile?.bust).toBe(80)
        expect(profile?.waist).toBe(58)
        expect(profile?.hips).toBe(83)
        expect(profile?.birthplace).toBe('神奈川県')
        expect(profile?.hobby).toBe('ネットサーフィン')
        expect(profile?.avatarUrl).toBe('https://www.javbus.com/pics/actress/qs6_a.jpg')
    })
})

describe('JAVDB 演员解析', () => {
    it('搜索地址、结果卡片与逗号分隔别名', () => {
        expect(buildJavdbSearchUrl('明里つむぎ', 'https://www.javdb.com')).toBe('https://javdb.com/search?q=%E6%98%8E%E9%87%8C%E3%81%A4%E3%82%80%E3%81%8E&f=actor')
        const hits = parseJavdbSearch(JAVDB_SEARCH, 'https://javdb.com')
        expect(hits).toHaveLength(1)
        expect(hits[0].url).toBe('https://javdb.com/actors/M4Q7')
        expect(hits[0].names).toContain('明里つむぎ')
        expect(pickJavdbHit(hits, ['明里つむぎ'])?.url).toBe('https://javdb.com/actors/M4Q7')
    })

    it('详情解析：请求名匹配时保留现有名字做主名，其余进别名，取背景头像', () => {
        const profile = parseJavdbDetail(JAVDB_DETAIL, 'https://javdb.com/actors/M4Q7', '明里つむぎ')
        expect(profile?.name).toBe('明里つむぎ')
        expect(profile?.aliases).toContain('明里紬')
        expect(profile?.avatarUrl).toBe('https://c0.jdbstatic.com/avatars/m4/M4Q7.jpg')
        expect(profile?.birthday).toBeNull()
        expect(profile?.bio).toBeNull()
    })
})
