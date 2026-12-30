/** 标签字典：标签页用它列出全部标签与影片数（只返回有影片的）。 */
import { getDb } from '../db/index.ts'
import { loadTagList } from '../db/itemTags.ts'

export default defineEventHandler(() => {
    const list = loadTagList(getDb())
    return {
        list,
        total: list.length,
        /** 所有标签下的影片数（同一部片多个标签会重复计） */
        tagged: list.reduce((sum, item) => sum + item.count, 0)
    }
})
