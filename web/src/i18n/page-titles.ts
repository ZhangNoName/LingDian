import type { LocationQuery } from 'vue-router'
import type { Locale } from './locale'
import { warehouseSection } from '@/config/warehouse-navigation'
const titles: Record<string, [string, string]> = {
  dashboard: ['工作台', 'Business overview'],
  pos: ['点餐台', 'Point of sale'],
  'pos-display': ['顾客屏', 'Customer display'],
  stores: ['门店设置', 'Store settings'],
  products: ['商品与菜单', 'Products & menu'],
  orders: ['订单管理', 'Orders'],
  analytics: ['经营分析', 'Business analytics'],
  settings: ['系统设置', 'Settings'],
  login: ['商家登录', 'Merchant sign-in'],
  'forgot-password': ['重设密码', 'Reset password'],
  'change-password': ['修改密码', 'Change password'],
  'profile-nickname': ['个人资料', 'Profile'],
  members: ['用户与会员', 'Members'],
  marketing: ['营销中心', 'Marketing'],
  finance: ['财务结算', 'Finance'],
}
export function pageTitle(name: unknown, locale: Locale, query?: LocationQuery): string {
  if (name === 'warehouse') return warehouseSection(query).label[locale]
  const value = titles[String(name)]
  return value?.[locale === 'en-US' ? 1 : 0] ?? (locale === 'en-US' ? 'LingDian Console' : '零点管理后台')
}
