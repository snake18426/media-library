/** 影片库列表：带每个库的条目数。 */
import { listLibraries } from '../../db/libraries.ts'

export default defineEventHandler(() => {
    return { list: listLibraries() }
})
