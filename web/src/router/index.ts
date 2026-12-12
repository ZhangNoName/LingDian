import { createRouter, createWebHistory } from 'vue-router'
import { merchantSession } from '@/auth/session'
import AdminLayout from '@/layouts/admin-layout/index.vue'
import LoginPage from '@/views/auth/login.vue'
import ForgotPasswordPage from '@/views/auth/forgot-password.vue'
import { plannedModulesEnabled } from '@/config/features'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/pos/display', name: 'pos-display', component: () => import('@/views/pos/CustomerDisplay.vue'), meta: { public: true, title: '顾客屏' } },
    { path: '/login', name: 'login', component: LoginPage, meta: { title: '商家登录', public: true } },
    { path: '/forgot-password', name: 'forgot-password', component: ForgotPasswordPage, meta: { title: '忘记密码', public: true } },
    {
      path: '/',
      component: AdminLayout,
      children: [
        { path: '', name: 'dashboard', component: () => import('@/views/dashboard/index.vue'), meta: { title: '工作台' } },
        { path: 'pos', name: 'pos', component: () => import('@/views/pos/index.vue'), meta: { title: '点餐台' } },
        { path: 'stores', name: 'stores', component: () => import('@/views/stores/index.vue'), meta: { title: '门店设置' } },
        { path: 'products', name: 'products', component: () => import('@/views/products/index.vue'), meta: { title: '商品与菜单' } },
        { path: 'orders', name: 'orders', component: () => import('@/views/orders/index.vue'), meta: { title: '订单管理' } },
        { path: 'warehouse', name: 'warehouse', component: () => import('@/views/warehouse/index.vue'), meta: { title: '库存管理' } },
        { path: 'analytics', name: 'analytics', component: () => import('@/views/analytics/index.vue'), meta: { title: '经营分析' } },
        ...(plannedModulesEnabled ? [
          { path: 'members', name: 'members', component: () => import('@/views/members/index.vue'), meta: { title: '用户与会员' } },
          { path: 'marketing', name: 'marketing', component: () => import('@/views/marketing/index.vue'), meta: { title: '营销中心' } },
          { path: 'finance', name: 'finance', component: () => import('@/views/finance/index.vue'), meta: { title: '财务结算' } },
        ] : []),
        { path: 'settings', name: 'settings', component: () => import('@/views/settings/index.vue'), meta: { title: '系统设置' } },
        { path: 'profile/nickname', name: 'profile-nickname', redirect: { name: 'settings', query: { edit: 'nickname' } } },
        { path: 'password/change', name: 'change-password', component: () => import('@/views/auth/change-password.vue'), meta: { title: '修改密码' } },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to) => {
  if (to.meta.public) return true
  let authenticated: boolean
  try {
    authenticated = await merchantSession.ensureAccessToken()
  } catch {
    return { name: 'login', query: { redirect: to.fullPath, notice: 'session-unavailable' } }
  }
  if (authenticated) {
    if (merchantSession.getUser()?.mustChangePassword) {
      return to.name === 'change-password' || { name: 'change-password' }
    }
    if (to.name === 'change-password') {
      return { name: 'settings', query: { edit: 'password' }, replace: true }
    }
    return true
  }
  return { name: 'login', query: { redirect: to.fullPath } }
})
