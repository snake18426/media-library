import type { FetchOptions } from 'nuxt/app'
/** 统一请求封装：401 跳登录、错误结构化返回、类型化泛型。 */
/* 统一请求封装：401 自动跳转登录，错误结构化返回（保持旧调用签名） */

/** 从未知异常中安全提取展示文案 */
export const toErrorMessage = (err: unknown, fallback = '请求失败'): string => {
    const e = err as ErrorLike | undefined
    return e?.response?._data?.msg || e?.data?.msg || e?.msg || e?.message || fallback
}

const handleUnauthorized = (err: unknown): void => {
    if (typeof window === 'undefined') return
    const e = err as ErrorLike | undefined
    const status = e?.response?.status
    if (status === 401 && !window.location.pathname.startsWith('/login')) {
        navigateTo('/login', { replace: true })
    }
}

const wrap = (err: unknown, fallback: string): ApiResult => {
    handleUnauthorized(err)
    return { error: true, msg: toErrorMessage(err, fallback) }
}

/* 响应式GET请求 */
export const useGet = async <T = Record<string, unknown>>(url: string, query: Record<string, unknown> = {}): Promise<ApiResult<T>> => {
    try {
        const res = await useFetch(url, { method: 'get', query })
        return (res.data.value ?? {}) as ApiResult<T>
    } catch (err) {
        return wrap(err, '请求失败') as ApiResult<T>
    }
}

/* 响应式POST请求 */
export const usePost = async <T = Record<string, unknown>>(url: string, body: object = {}, headers: Record<string, string> = {}): Promise<ApiResult<T>> => {
    try {
        const res = await useFetch(url, { method: 'post', body, headers })
        return (res.data.value ?? {}) as ApiResult<T>
    } catch (err) {
        return wrap(err, '请求失败') as ApiResult<T>
    }
}

export const httpGet = async <T = Record<string, unknown>>(url: string, query: Record<string, unknown> = {}, opts: Record<string, unknown> = {}): Promise<ApiResult<T>> => {
    try {
        return (await $fetch<ApiResult<T>>(url, { method: 'GET', query, ...opts } as FetchOptions)) ?? ({} as ApiResult<T>)
    } catch (err) {
        return wrap(err, '请求失败') as ApiResult<T>
    }
}

export const httpPost = async <T = Record<string, unknown>>(url: string, body: object = {}, opts: Record<string, unknown> = {}): Promise<ApiResult<T>> => {
    try {
        return (await $fetch<ApiResult<T>>(url, { method: 'POST', body, ...opts } as FetchOptions)) ?? ({} as ApiResult<T>)
    } catch (err) {
        return wrap(err, '请求失败') as ApiResult<T>
    }
}
