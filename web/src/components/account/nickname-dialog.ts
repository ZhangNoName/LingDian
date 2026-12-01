import type { InjectionKey } from 'vue'

export const openNicknameDialogKey: InjectionKey<(event: MouseEvent) => void> = Symbol('openNicknameDialog')
