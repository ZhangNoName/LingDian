import type { PlatformUserSummary } from '@lingdian/contracts'
import { describe, expect, it } from 'vitest'
import { changedUserFields, normalizeUserForm, validateUserForm, type UserFormState } from './user-form'

const valid: UserFormState = { nickname: '店长', username: 'manager', phone: '13800000000', password: 'strong-password', roles: ['USER'], storeIds: [] }

describe('platform user form rules', () => {
  it('requires a store for merchant accounts', () => {
    expect(validateUserForm({ ...valid, roles: ['MERCHANT'] }, true).some((message) => message.includes('至少选择一个门店'))).toBe(true)
  })
  it('requires normalized account names and twelve-character create passwords', () => {
    expect(validateUserForm({ ...valid, username: 'BAD NAME' }, true).some((message) => message.includes('账号格式'))).toBe(true)
    expect(validateUserForm({ ...valid, password: 'short' }, true).some((message) => message.includes('至少 12 位'))).toBe(true)
  })
  it('removes store scope when merchant role is removed', () => {
    expect(normalizeUserForm({ ...valid, storeIds: ['store-1'] })).toEqual({ ...valid, storeIds: [] })
  })
  it('edits a social-login profile without a local account or phone', () => {
    const user: PlatformUserSummary = {
      userId: 'user-1', nickname: null, username: null, phone: null, roles: ['USER'], storeIds: [],
      status: 'ACTIVE', mustChangePassword: false, lastLoginAt: null, createdAt: '',
    }
    const form = { ...valid, username: '', phone: '', nickname: '新昵称' }
    expect(validateUserForm(form, false)).toEqual([])
    expect(changedUserFields(user, form)).toEqual({ nickname: '新昵称' })
    expect(validateUserForm(form, false, true)).toContain('请输入有效的中国大陆手机号')
  })

  it('only submits role or store assignments when the assignment set changes', () => {
    const user: PlatformUserSummary = {
      ...valid, userId: 'merchant', roles: ['USER', 'MERCHANT'], storeIds: ['a', 'b'],
      status: 'ACTIVE', mustChangePassword: false, lastLoginAt: null, createdAt: '',
    }
    const form: UserFormState = { ...valid, roles: ['MERCHANT', 'USER'], storeIds: ['b', 'a'] }
    expect(changedUserFields(user, form)).toEqual({})
    expect(changedUserFields(user, { ...form, storeIds: ['b'] })).toEqual({ storeIds: ['b'] })
    expect(changedUserFields(user, { ...form, roles: ['USER'] })).toEqual({ roles: ['USER'], storeIds: [] })
  })
})
