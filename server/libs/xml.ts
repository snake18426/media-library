/** xml-js 读写封装：统一 compact 模式与错误处理。 */
import { readFile, writeFile } from 'fs/promises'
import convert from 'xml-js'
import type { Element, ElementCompact } from 'xml-js'

/**
 * 读取并解析 XML 文件（compact 模式）。
 * 读取或解析失败时返回 null，由调用方决定是否回退默认值。
 */
export async function parseXmlFile(filePath: string): Promise<Element | ElementCompact | null> {
    if (!filePath) {
        throw new Error('文件路径没有！')
    }
    const xml = await readFile(filePath, 'utf8')
    const options = { compact: true, ignoreComment: true, alwaysChildren: false }
    try {
        return convert.xml2js(xml, options)
    } catch (err) {
        console.error(err)
    }
    return null
}

/**
 * @param {string} filePath
 * @param {Object} data
 * @returns {Promise<null>|Error}
 * */
/**
 * 将对象序列化为 XML 并写入文件（4 空格缩进）。
 */
export async function generateXmlFile(filePath: string, data: Element | ElementCompact): Promise<void> {
    if (!filePath) {
        throw new Error('文件路径没有！')
    }
    if (!data) {
        throw new Error('数据对象没有！')
    }
    const options = { compact: true, ignoreComment: true, spaces: 4 }
    const xml = convert.js2xml(data, options)
    await writeFile(filePath, xml)
}

/* const xmlPath = path.join('\\movie\\JAV无码\\藤嶋直\\021619_812 M痴女 藤嶋直\\021619_812.xml')
const filePath = path.join('\\movie\\JAV无码\\藤嶋直\\021619_812 M痴女 藤嶋直\\021619_812.nfo')
const data = 解析xml文件(xmlPath)
生成xml文件(filePath, data) */
