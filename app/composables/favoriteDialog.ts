/** 收藏弹窗状态：卡片和详情页都通过它唤起同一个弹窗，避免各处各写一套。 */
export const useFavoriteDialog = () => {
    const state = useState<{ visible: boolean; item: MovieListItem | null }>('favorite-dialog', () => ({ visible: false, item: null }))

    const open = (item: MovieListItem): void => {
        state.value = { visible: true, item }
    }
    const close = (): void => {
        state.value = { ...state.value, visible: false }
    }
    return { state, open, close }
}

/**
 * 收藏变更计数：useFetch / useState 的 data 是 shallowRef，直接改 item.favorite 不会触发重渲染。
 * 任何一处收藏状态变化后 +1，卡片与详情页监听它重新读一遍字段即可。
 */
export const useFavoriteTick = () => useState('favorite-tick', () => 0)
