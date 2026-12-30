/** 数据源地址构造单测：有码 / 无码必须落在不同路径。 */
import { describe, expect, it } from 'bun:test'
import { buildSearchUrl } from '../server/service/datasources/JAVBUS/search.ts'

describe('JAVBUS 搜索地址', () => {
    it('有码片走主站搜索', () => {
        expect(buildSearchUrl({ code: 'IPX-001' }, 'https://www.javbus.com')).toBe('https://www.javbus.com/search/IPX-001&type=&parent=ce')
    })

    it('无码片走 /uncensored/ 目录', () => {
        expect(buildSearchUrl({ code: 'HEYZO-2205', uncensored: true }, 'https://www.javbus.com')).toBe('https://www.javbus.com/uncensored/search/HEYZO-2205&type=&parent=ce')
    })
})
