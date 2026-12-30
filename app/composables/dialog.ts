/** 通用确认 / 输入弹窗：基于 TDesign DialogPlugin，返回 Promise 方便在 await 流程里用。 */
import { h, ref } from 'vue'
import { DialogPlugin, Input } from 'tdesign-vue-next'

export const confirmDialog = (header: string, body: string, confirmText = '确定'): Promise<boolean> =>
    new Promise((resolve) => {
        const dialog = DialogPlugin.confirm({
            header,
            body,
            theme: 'warning',
            confirmBtn: confirmText,
            cancelBtn: '取消',
            onConfirm: () => {
                dialog.destroy()
                resolve(true)
            },
            onCancel: () => {
                dialog.destroy()
                resolve(false)
            },
            onClose: () => {
                dialog.destroy()
                resolve(false)
            }
        })
    })

export const promptDialog = (header: string, placeholder = '', defaultValue = ''): Promise<string | null> =>
    new Promise((resolve) => {
        const value = ref(defaultValue)
        const dialog = DialogPlugin.confirm({
            header,
            confirmBtn: '确定',
            cancelBtn: '取消',
            body: () =>
                h('div', { style: 'display:flex;flex-direction:column;gap:8px' }, [
                    // TDesign Input 用的是 modelValue，传 value 会被忽略（表现为输入框空白）
                    h(Input, {
                        modelValue: value.value,
                        placeholder,
                        autofocus: true,
                        clearable: true,
                        'onUpdate:modelValue': (next: string) => {
                            value.value = next
                        }
                    })
                ]),
            onConfirm: () => {
                dialog.destroy()
                resolve(value.value.trim() || null)
            },
            onCancel: () => {
                dialog.destroy()
                resolve(null)
            },
            onClose: () => {
                dialog.destroy()
                resolve(null)
            }
        })
    })
