import type { AuthRole, PlatformUserSummary, UpdatePlatformUserRequest } from '@lingdian/contracts'

export type UserFormState = {
  nickname: string
  username: string
  phone: string
  password: string
  roles: AuthRole[]
  storeIds: string[]
}

export function validateUserForm(form: UserFormState, creating: boolean, phoneRequired = creating): string[] {
  const errors: string[] = []
  if (creating && !/^[a-z0-9._-]{3,64}$/.test(form.username.trim().toLowerCase())) errors.push('账号格式应为 3–64 位小写字母、数字或 ._-')
  if ((phoneRequired || form.phone.trim()) && !/^(?:\+86)?1[3-9]\d{9}$/.test(form.phone.trim())) errors.push('请输入有效的中国大陆手机号')
  if (creating && form.password.length < 12) errors.push('初始密码至少 12 位')
  if (form.roles.length === 0) errors.push('至少选择一个角色')
  if (form.roles.includes('MERCHANT') && form.storeIds.length === 0) errors.push('商家角色至少选择一个门店')
  return errors
}

export function normalizeUserForm(form: UserFormState): UserFormState {
  return {
    ...form,
    nickname: form.nickname.trim(),
    username: form.username.trim().toLowerCase(),
    phone: form.phone.trim(),
    roles: [...new Set(form.roles)],
    storeIds: form.roles.includes('MERCHANT') ? [...new Set(form.storeIds)] : [],
  }
}

function sameValues(left: readonly string[], right: readonly string[]) {
  const values = new Set(right)
  return left.length === values.size && left.every((value) => values.has(value))
}

export function changedUserFields(user: PlatformUserSummary, form: UserFormState): UpdatePlatformUserRequest {
  const value = normalizeUserForm(form)
  const patch: UpdatePlatformUserRequest = {}
  if (value.nickname !== (user.nickname ?? '')) patch.nickname = value.nickname
  if (user.phone && value.phone !== user.phone) patch.phone = value.phone
  if (!sameValues(value.roles, user.roles)) patch.roles = value.roles
  if (!sameValues(value.storeIds, user.storeIds)) patch.storeIds = value.storeIds
  return patch
}
