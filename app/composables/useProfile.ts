/**
 * 个人资料（昵称 / 头像）的共享状态。
 * 顶栏头像与「个人设置」页读同一份，页面里保存后顶栏立刻跟着变，不用刷新。
 */
export interface ProfileState {
    name: string
    displayName: string
    username: string
    avatar: string
}

export const useProfileState = () =>
    useState<ProfileState>('profile', () => ({ name: '', displayName: '', username: '', avatar: '' }))
