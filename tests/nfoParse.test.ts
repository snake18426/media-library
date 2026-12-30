/** NFO 解析要对「不规范」的文件活下来：手搓的、Jellyfin/Kodi 导出的都可能缺字段。 */
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const { parseNfoFile } = await import('../server/libs/nfo.ts')

let dir = ''
const write = (name: string, xml: string): string => {
    const file = join(dir, `${name}.nfo`)
    writeFileSync(file, xml, 'utf8')
    return file
}

beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'vt-nfo-'))
})

afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
})

describe('NFO 解析', () => {
    it('规范 NFO：番号与标题都取到，标题里的番号被去掉', async () => {
        const file = write('ABC-123', `<?xml version="1.0" encoding="utf-8"?>
<movie><num>ABC-123</num><title>ABC-123 某部影片</title><plot>简介</plot></movie>`)
        const info = await parseNfoFile(file)
        expect(info?.code).toBe('ABC-123')
        expect(info?.title).toBe('某部影片')
        expect(info?.plot).toBe('简介')
    })

    it('缺 <num> 的 Jellyfin 导出：不抛错，番号退回文件名', async () => {
        const file = write('FC2-1560667', `<?xml version="1.0" encoding="utf-8"?>
<movie><plot /><lockdata>false</lockdata><title>FC2</title><runtime>60</runtime><fileinfo><streamdetails /></fileinfo></movie>`)
        const info = await parseNfoFile(file)
        expect(info?.code).toBe('FC2-1560667')
        expect(info?.title).toBe('FC2')
    })

    it('只有 <title>、没有 <num>：标题原样保留，不被误删', async () => {
        const file = write('FC2-999', `<movie><title>某 FC2 作品</title></movie>`)
        const info = await parseNfoFile(file)
        expect(info?.code).toBe('FC2-999')
        expect(info?.title).toBe('某 FC2 作品')
    })

    it('空的 <num/>：按缺失处理，退回文件名', async () => {
        const file = write('FC2-777', `<movie><num /><title>标题</title></movie>`)
        const info = await parseNfoFile(file)
        expect(info?.code).toBe('FC2-777')
    })

    it('没有 movie 根节点：返回 null（扫描按无元数据处理）', async () => {
        const file = write('broken', `<html><body>不是 NFO</body></html>`)
        expect(await parseNfoFile(file)).toBeNull()
    })
})
