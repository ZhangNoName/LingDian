import type { AuthRole } from '@lingdian/contracts'
import type { AdminPermission } from '../auth/permissions'
import { hasPermission } from '../auth/permissions'

export type NavigationIcon = 'users' | 'settings' | 'monitoring'
export type NavigationItem = {
  path: string
  label: string
  icon?: NavigationIcon
  permission?: AdminPermission
  children?: NavigationItem[]
}

export const navigationItems: NavigationItem[] = [
  {
    path: '/accounts', label: '账号管理', icon: 'users', children: [
      { path: '/accounts/admins', label: '管理员账号', permission: 'users:read' },
      { path: '/accounts/merchants', label: '商家账号', permission: 'users:read' },
      { path: '/accounts/users', label: '普通用户', permission: 'users:read' },
    ],
  },
  {
    path: '/system', label: '运维中心', icon: 'monitoring', children: [
      { path: '/system/monitoring', label: '系统监控', permission: 'monitoring:read' },
      { path: '/system/errors', label: '错误事件', permission: 'logs:read' },
      { path: '/system/alerts', label: '告警', permission: 'monitoring:read' },
      { path: '/system/logs', label: '系统日志', permission: 'logs:read' },
    ],
  },
  { path: '/system/branding', label: '品牌配置', icon: 'settings', permission: 'branding:write' },
]

export function visibleNavigationItems(roles: AuthRole[]): NavigationItem[] {
  return navigationItems.flatMap((item) => {
    if (item.children) {
      const children = item.children.filter((child) => !child.permission || hasPermission(roles, child.permission))
      return children.length ? [{ ...item, children }] : []
    }
    return !item.permission || hasPermission(roles, item.permission) ? [item] : []
  })
}
