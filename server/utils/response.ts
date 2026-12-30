/** 统一 API 响应结构（error / msg）。 */
export interface ErrorResponse {
    error: true
    msg: string
}

export interface OkResponse {
    error?: false
    msg: string
}

export function useErrorRes(msg: string): ErrorResponse {
    return {
        error: true,
        msg
    }
}

export function useOkRes(msg: string): OkResponse {
    return {
        msg
    }
}
