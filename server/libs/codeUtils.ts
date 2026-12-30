/** 番号工具：从文件名解析番号、判断是否无码。 */
import { globalState } from './globalState.ts'

const basic = /([a-zA-Z]{3,6})(\d{2,4})/
const fc2XXXXXX = /\((\d{6,8})\)/i
const fc2ppvXXXXXX = /FC2([-_\s])?(PPV)?([-_\s])?(\d{6,8})/i
const XXX_AV_XXXXX = /xxx([-_\s])?av([-_\s])?(\d{5})/i
const jpgc = /jpgc(\d{4})/i
const XV = /XV(\d{2})/i
const RED = /RED(\d{3})/i
const HODV = /(HODV|TW)[-_\s]?(\d{5})/i
const DNK = /DNK(\d{2,3})/i
const MTB = /MTB([-_\s])?(\d{3})/i
const JukujoXXXX = /Jukujo[-_\s]?(\d{4})/i
const XXXXXX_XXX = /(\d{6}[-_]\d{2,3})/
const XXXXXX_XXX_XX = /(\d{6}[-_]\d{3,4}[-_][0-2]{2})/
const th101 = /(th101[_-]\d{3}[_-]\d{6})/
const thousand = /(\d{6}[_-][a-z_A-Z]+)/i
const DTSGXXXXX = /([a-zA-Z]{3,4})00(\d{3})/i
const hamesamuraiXXXX = /hamesamurai[_-]?(\d{4})/i
const TOKYOHOT = /[nk]\d{4}/i
const T28_XXX = /t28[-_]\d{3}/i
const $16ID_XXX = /16id[-_]\d{3}/i
const MM3D2DBD_XXX = /.*(2d)?(3d)?bd([-_])(\d{2,3})/i
const MMMXXXornXXXXorkXXXX = /(([a-zA-Z]{1,7})?(\d)?[a-zA-Z]{1,7}[_-]([a-zA-Z])?\d{2,4})|[nk]\d{4}/i

/**
 * 分集后缀：-1 / _2 / -a / -b / -cd1 / _cd3 这类标记。
 * 数字只匹配单个 1-5、字母只匹配单个 a/b/d/e（c 表示中文字幕，见 parseFilenameVariant），
 * 避免把 110325-001 这类番号尾段误删。
 */
const MULTI_PART_SUFFIX = /[-_](?:cd)?[1-5]$|[-_][abde]$/i

/**
 * 版本标记：-U = AI 去码，-C = 中文字幕。
 * 末尾可以有多个字母连写（-UC / -CU），也允许用分隔符分开（-U-C）。
 */
const VARIANT_FLAG = /[-_]([uc]+)$/i

/** 文件名末尾版本标记的解析结果 */
export interface FilenameVariant {
    /** 去掉版本标记后的文件名 */
    baseName: string
    /** AI 去码版本（文件名带 -U） */
    aiUncensored: boolean
    /** 中文字幕版本（文件名带 -C） */
    chineseSubtitle: boolean
}

/**
 * 解析文件名末尾的版本标记，并从文件名中剥离。
 * 例：ABP-186-UC.mp4 → baseName=ABP-186、AI 去码、中文字幕。
 * 分集标记与版本标记可能交替出现（ABP-186-UC-cd1），因此循环剥离直到稳定。
 * @param fileName 不含扩展名的文件名
 */
export function parseFilenameVariant(fileName: string): FilenameVariant {
    let baseName = fileName
    let aiUncensored = false
    let chineseSubtitle = false
    for (;;) {
        const before = baseName
        const matched = VARIANT_FLAG.exec(baseName)
        if (matched) {
            for (const flag of matched[1].toUpperCase()) {
                if (flag === 'U') {
                    aiUncensored = true
                } else {
                    chineseSubtitle = true
                }
            }
            baseName = baseName.slice(0, matched.index)
        }
        // 版本标记剥掉后，末尾可能又露出分集标记，一并去掉
        baseName = stripMultiPartSuffix(baseName)
        if (baseName === before) break
    }
    return { baseName, aiUncensored, chineseSubtitle }
}

/**
 * 去掉文件名末尾的分集标记。
 * 分集视频的元数据来自同一个 NFO，例如 ABC-123-cd2.mp4 应对应 ABC-123.nfo。
 * @param fileName 不含扩展名的文件名
 * @returns 去掉分集标记后的主文件名；没有分集标记时原样返回
 */
export function stripMultiPartSuffix(fileName: string): string {
    return fileName.replace(MULTI_PART_SUFFIX, '')
}

/**
 * 从文件名中解析番号。
 * 会先按全局「文件名替换规则」清洗，再依次匹配常见厂牌 / FC2 / 素人格式。
 * @param Name 不含扩展名的文件名
 * @returns 规范化番号；无法识别时返回空字符串
 */
export function parseCode(Name: string): string {
    let name = Name
    globalState.filenameReplaceRules.forEach((_) => {
        name = name.replace(_, '')
    })
    // 解析 (FC2)(745325) 这种格式
    let res = fc2XXXXXX.exec(name)
    if (res) {
        return 'fc2-' + res[1]
    }
    // 解析 fc2-1197848、FC2PPV-1197848、FC2-PPV-1197848 这种格式
    res = fc2ppvXXXXXX.exec(name)
    if (res) {
        return 'fc2-' + res[4]
    }
    // 解析 XXX-AV-20210
    res = XXX_AV_XXXXX.exec(name)
    if (res) {
        return 'XXX-AV-' + res[3]
    }
    // 解析 jpgc0109 这种格式
    res = jpgc.exec(name)
    if (res) {
        return 'jpgc' + res[1]
    }
    // 解析 RED200 这种格式
    res = RED.exec(name)
    if (res) {
        return 'RED' + res[1]
    }
    // 解析 XV58 这种格式
    res = XV.exec(name)
    if (res) {
        return 'XV' + res[1]
    }
    // 解析 DNK02 这种格式
    res = DNK.exec(name)
    if (res) {
        return 'DNK' + res[1]
    }
    // 解析 MTB003 这种格式
    res = MTB.exec(name)
    if (res) {
        return 'MTB' + res[2]
    }
    // 解析 Jukujo3281 这种格式
    res = JukujoXXXX.exec(name)
    if (res) {
        return 'Jukujo' + res[1]
    }
    // 解析 t28-172 这种格式
    res = T28_XXX.exec(name)
    if (res) {
        return res[0]
    }
    // 解析 16ID-012 这种格式
    res = $16ID_XXX.exec(name)
    if (res) {
        return res[0]
    }
    // 解析 HODV-21554 这种格式
    res = HODV.exec(name)
    if (res) {
        return res[0]
    }
    // 解析 151225_1015_01 这种格式
    res = XXXXXX_XXX_XX.exec(name)
    if (res) {
        return res[0]
    }
    // 解析 1pondo-021619_812 这种格式
    res = XXXXXX_XXX.exec(name)
    if (res) {
        return res[1]
    }
    // 解析 th101-040-111304 这种格式
    res = th101.exec(name)
    if (res) {
        return res[0]
    }
    // 解析 091009-YU ロリ物語『第１弾！動かない人形ゴスロリ』这种格式
    res = thousand.exec(name)
    if (res) {
        return res[0]
    }
    // 解析 DTSG00128 这种格式
    res = DTSGXXXXX.exec(name)
    if (res) {
        return res[1] + '-' + res[2]
    }
    // 解析 hamesamurai0035 这种格式
    res = hamesamuraiXXXX.exec(name)
    if (res) {
        return 'hamesamurai-' + res[1]
    }
    // 解析 cw3d2dbd-001、mcb3dbd-001、sm3d2dbd-001、s3dbd-001、s2mbd-001、mk3d2dbd-001 这种格式
    res = MM3D2DBD_XXX.exec(name)
    if (res) {
        return res[0]
    }
    // 解析 SKY-212 SKY212 这种格式
    res = basic.exec(name)
    if (res) {
        return res[1] + '-' + res[2]
    }
    // 解析 ABS-001、IPTD-888、SW-001、n0229、k0229、heyzo-1001、S2M-001、S2MBD-001、CWP-001、cwdv-001、CWPBD-001、roselip-001、hamesamurai-001、[ThZu.Cc]heyzo_hd_1939_full 这种格式
    res = MMMXXXornXXXXorkXXXX.exec(name)
    if (res) {
        return res[0]
    }
    return ''
}

/**
 * 判断番号是否属于无码片。
 * @param number 规范化后的番号
 * @param uncensoredCodeRules 无码前缀规则（来自配置）
 */
export function isUncensored(number: string, uncensoredCodeRules: string[]): boolean {
    if (!number) {
        return false
    }
    const name = number.toLowerCase()
    return uncensoredCodeRules.some(
        (key) =>
            name.startsWith(key) ||
            TOKYOHOT.test(name) ||
            XXXXXX_XXX.test(name) || // 030312_01 021816-099
            XXXXXX_XXX_XX.test(name) || // 021816-099
            thousand.test(name)
    ) // 120316-SAKI_NOZOMI
}

// console.log(解析番号('XV58.mp4'))
