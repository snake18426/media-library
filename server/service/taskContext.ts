/**
 * 当前正在执行的任务 id。
 *
 * 队列是单 worker（一次只跑一个任务），所以用模块级变量就够，不用把 taskId 一路往下传。
 * 扫描、补全演员这些流程只管调 logTask()，日志自然落到当前任务的 id 下，
 * 任务页点「日志」就能看到它们 —— 以前只有刮削流水线在写日志，
 * 扫描和更新演员资料的任务点了日志是空的。
 */
import { appendScrapeLog } from './scrapeLog.ts'

let currentTaskId = ''

export const setCurrentTaskId = (id: string): void => {
    currentTaskId = id || ''
}

export const getCurrentTaskId = (): string => currentTaskId

/** 往当前任务的日志里写一条；不在任务里（比如手动调用）时 taskId 为空，照样落库 */
export const logTask = (level: 'info' | 'warn' | 'error', stage: string, message: string, code = ''): void => {
    appendScrapeLog({ taskId: currentTaskId, code, level, stage, message })
}
