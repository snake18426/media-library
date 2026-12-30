/** 多源元数据合并单测。 */
import { describe, expect, it } from 'bun:test'
import { mergeMovieInfo } from '../server/service/scrape/mergeMetadata.ts'

describe('合并影片资料', () => {
    it('按优先级取文本字段，合并数组字段去重', () => {
        const result = mergeMovieInfo([
            { source: 'JAVDB', data: { title: '标题A', actors: ['演员A', '演员B'], genres: ['剧情', '经典'] } },
            { source: 'JAVBUS', data: { title: '标题B', actors: ['演员A'], genres: ['剧情'] } }
        ])
        expect(result.title).toBe('标题A')
        expect(result.actors).toEqual(['演员A', '演员B'])
        expect(result.genres).toEqual(['剧情', '经典'])
        expect(result.source).toEqual(['JAVDB', 'JAVBUS'])
    })

    it('忽略无标题的失败结果', () => {
        const result = mergeMovieInfo([
            { source: 'AVMOO', data: { code: 'ABC-123' } },
            { source: 'JAVDB', data: { title: '有效标题', code: 'ABC-123' } }
        ])
        expect(result.title).toBe('有效标题')
        expect(result.source).toEqual(['JAVDB'])
    })

    it('全部无效时返回 null', () => {
        expect(mergeMovieInfo([{ source: 'X', data: {} }])).toBeNull()
    })

    it('按自定义源顺序取值', () => {
        const results = [
            { source: 'JAVDB' as SiteKey, data: { title: '标题A', plot: '简介A' } },
            { source: 'JAVBUS' as SiteKey, data: { title: '标题B', plot: '' } }
        ]
        // 默认按传入顺序
        expect(mergeMovieInfo(results).title).toBe('标题A')
        // 指定 JAVBUS 优先后，标题取 B
        expect(mergeMovieInfo(results, { order: ['JAVBUS', 'JAVDB'] }).title).toBe('标题B')
        // JAVBUS 没有简介，自动落到下一个源
        expect(mergeMovieInfo(results, { order: ['JAVBUS', 'JAVDB'] }).plot).toBe('简介A')
    })

    it('字段级来源多选：只从选中的源按顺序取值', () => {
        const results = [
            { source: 'JAVDB' as SiteKey, data: { title: '标题A', actors: ['演员A'], plot: '简介A' } },
            { source: 'JAVBUS' as SiteKey, data: { title: '标题B', actors: ['演员B'], plot: '简介B' } },
            { source: 'JAVLIBRARY' as SiteKey, data: { title: '标题C', actors: ['演员C'] } }
        ]
        // 多选只保留 JAVLIBRARY / JAVBUS，按 order 顺序取 JAVBUS 的标题和简介
        const multi = mergeMovieInfo(results, {
            order: ['JAVDB', 'JAVBUS', 'JAVLIBRARY'],
            fields: { title: ['JAVLIBRARY', 'JAVBUS'], plot: ['JAVBUS', 'JAVLIBRARY'], actors: ['JAVDB', 'JAVLIBRARY'] }
        })
        expect(multi.title).toBe('标题B')
        expect(multi.plot).toBe('简介B')
        expect(multi.actors).toEqual(['演员A', '演员C'])

        // 只保留一个来源时，不再从其他源补值
        const single = mergeMovieInfo(results, {
            order: ['JAVDB', 'JAVBUS', 'JAVLIBRARY'],
            fields: { title: ['JAVLIBRARY'], plot: ['JAVDB'] }
        })
        expect(single.title).toBe('标题C')
        expect(single.plot).toBe('简介A')
    })

    it('字段来源可排除某个源：未选中的源即使有值也不采用', () => {
        const results = [
            { source: 'JAVDB' as SiteKey, data: { title: '标题A', actors: ['演员A'], plot: '简介A' } },
            { source: 'JAVBUS' as SiteKey, data: { title: '标题B', actors: ['演员B'], plot: '' } }
        ]
        // 排除 JAVDB：标题落到 JAVBUS，简介只有 JAVDB 有 → 留空，不从被排除的源取
        const merged = mergeMovieInfo(results, {
            order: ['JAVDB', 'JAVBUS'],
            fields: { title: ['JAVBUS'], actors: ['JAVBUS'], plot: ['JAVBUS'] }
        })
        expect(merged.title).toBe('标题B')
        expect(merged.plot).toBeUndefined()
        expect(merged.actors).toEqual(['演员B'])
    })

    it('多源合并保留剧照与女优头像：按源顺序去重，头像缺图时用后面的源补齐', () => {
        const merged = mergeMovieInfo([
            {
                source: 'GGJAV' as SiteKey,
                data: {
                    title: '标题A',
                    gallery: ['https://a/1.jpg', 'https://a/2.jpg'],
                    actorAvatars: [{ name: '演员A' }, { name: '演员B', avatarUrl: undefined }]
                }
            },
            {
                source: '7MMTV' as SiteKey,
                data: {
                    title: '标题B',
                    gallery: ['https://a/2.jpg', 'https://b/1.jpg'],
                    actorAvatars: [{ name: '演员A', avatarUrl: 'https://b/a.jpg' }, { name: '演员C', avatarUrl: 'https://b/c.jpg' }]
                }
            }
        ])
        expect(merged.gallery).toEqual(['https://a/1.jpg', 'https://a/2.jpg', 'https://b/1.jpg'])
        expect(merged.actorAvatars).toEqual([
            { name: '演员A', avatarUrl: 'https://b/a.jpg' },
            { name: '演员B', avatarUrl: undefined },
            { name: '演员C', avatarUrl: 'https://b/c.jpg' }
        ])
    })

    it('兼容旧配置：单源字符串与 auto', () => {
        const results = [
            { source: 'JAVDB' as SiteKey, data: { title: '标题A', plot: '简介A' } },
            { source: 'JAVBUS' as SiteKey, data: { title: '标题B', plot: '简介B' } }
        ]
        const legacy = mergeMovieInfo(results, { order: ['JAVDB', 'JAVBUS'], fields: { plot: 'JAVBUS', title: 'auto' } as never })
        expect(legacy.title).toBe('标题A')
        expect(legacy.plot).toBe('简介B')
    })
})
