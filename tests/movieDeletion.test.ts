/**
 * 删除影片的磁盘清单：只删清单内的文件，目录空了才删目录。
 * 全部在系统临时目录里造数据，不碰真实媒体库。
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { deleteMovieFiles, planMovieFileDeletion } from '../server/libs/movieDeletion.ts'
import type { MovieListItem } from '../types.ts'

let root = ''
let movieDir = ''

const touch = (target: string, content = 'x'): string => {
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
    return target
}

/** 造一条最小可用的影片记录 */
const fakeMovie = (filePath: string): MovieListItem =>
    ({
        id: 'id-1',
        code: 'ABC-123',
        title: '测试影片',
        fileName: 'ABC-123.mp4',
        filePath,
        folder: path.dirname(filePath)
    }) as unknown as MovieListItem

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-del-'))
    movieDir = path.join(root, 'ABC-123')
})

afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
})

describe('planMovieFileDeletion', () => {
    it('列出视频、NFO、海报、背景与外挂字幕', () => {
        const video = touch(path.join(movieDir, 'ABC-123.mp4'))
        touch(path.join(movieDir, 'ABC-123.nfo'))
        touch(path.join(movieDir, 'poster.jpg'))
        touch(path.join(movieDir, 'fanart.jpg'))
        touch(path.join(movieDir, 'ABC-123.srt'))

        const plan = planMovieFileDeletion(fakeMovie(video), [root])
        expect(plan.outside).toEqual([])
        expect(plan.folder).toBe(movieDir)
        expect(plan.files.map((file) => path.basename(file)).sort()).toEqual(['ABC-123.mp4', 'ABC-123.nfo', 'ABC-123.srt', 'fanart.jpg', 'poster.jpg'])
    })

    it('番号与文件名不一致时两套附属文件都算', () => {
        const video = touch(path.join(movieDir, '[Thz.la] ABC-123.mp4'))
        touch(path.join(movieDir, '[Thz.la] ABC-123.nfo'))
        touch(path.join(movieDir, 'ABC-123.nfo'))

        const plan = planMovieFileDeletion(fakeMovie(video), [root])
        expect(plan.files.map((file) => path.basename(file)).sort()).toEqual(['ABC-123.nfo', '[Thz.la] ABC-123.mp4', '[Thz.la] ABC-123.nfo'])
    })

    it('媒体库之外的路径进 outside，一个文件都不删', () => {
        const outside = touch(path.join(os.tmpdir(), 'vt-outside', 'ABC-123.mp4'))
        const plan = planMovieFileDeletion(fakeMovie(outside), [root])
        expect(plan.outside).toEqual([outside])
        expect(plan.files).toEqual([])
        expect(plan.folder).toBeNull()
        fs.rmSync(path.dirname(outside), { recursive: true, force: true })
    })

    it('库根目录本身不当作影片目录删掉', () => {
        const video = touch(path.join(root, 'ABC-123.mp4'))
        const plan = planMovieFileDeletion(fakeMovie(video), [root])
        expect(plan.folder).toBeNull()
    })
})

describe('deleteMovieFiles', () => {
    it('删完文件后目录空了就一并删除', () => {
        const video = touch(path.join(movieDir, 'ABC-123.mp4'))
        touch(path.join(movieDir, 'ABC-123.nfo'))
        touch(path.join(movieDir, 'poster.jpg'))

        const result = deleteMovieFiles(planMovieFileDeletion(fakeMovie(video), [root]))
        expect(result.deleted).toBe(3)
        expect(result.removedFolder).toBe(true)
        expect(fs.existsSync(movieDir)).toBe(false)
    })

    it('目录里还有别的文件时保留目录', () => {
        const video = touch(path.join(movieDir, 'ABC-123.mp4'))
        touch(path.join(movieDir, 'ABC-124.mp4'))
        touch(path.join(movieDir, 'note.txt'))

        const result = deleteMovieFiles(planMovieFileDeletion(fakeMovie(video), [root]))
        expect(result.deleted).toBe(1)
        expect(result.removedFolder).toBe(false)
        expect(result.keptFolderFiles.sort()).toEqual(['ABC-124.mp4', 'note.txt'])
        expect(fs.existsSync(path.join(movieDir, 'ABC-123.mp4'))).toBe(false)
        expect(fs.existsSync(path.join(movieDir, 'ABC-124.mp4'))).toBe(true)
    })

    it('文件已经不在也不报错', () => {
        const video = touch(path.join(movieDir, 'ABC-123.mp4'))
        const plan = planMovieFileDeletion(fakeMovie(video), [root])
        fs.unlinkSync(video)
        const result = deleteMovieFiles(plan)
        expect(result.deleted).toBe(0)
        expect(result.removedFolder).toBe(true)
    })
})
