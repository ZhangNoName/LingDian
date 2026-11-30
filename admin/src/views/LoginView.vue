<script setup lang="ts">
import { Alert } from '@lingdian/console-ui/alert'
import { BrandMark } from '@lingdian/console-ui/branding'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { Input, PasswordInput } from '@lingdian/console-ui/input'
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { adminSession } from '../auth/session'
import { firstAccessibleRoute } from '../auth/permissions'
import ThemeSwitcher from '../components/layout/ThemeSwitcher.vue'
import { getAdminAuthMessage } from '../auth/user-message'
import { safeInternalRedirect } from '../auth/redirect'
import { platformLogo, platformName } from '../services/branding'
const route = useRoute(); const router = useRouter()
const form = reactive({ username: '', password: '' }); const loading = ref(false); const error = ref('')
const retryingLogout = ref(false)
async function retryLogout() {
  if (retryingLogout.value || loading.value) return
  error.value = ''
  retryingLogout.value = true
  try {
    await adminSession.logout()
  } catch {
    error.value = '服务端暂时无法确认退出，请稍后重试。'
  } finally {
    retryingLogout.value = false
  }
}
async function submit() { if (loading.value) return; error.value = ''; loading.value = true; try { await adminSession.login(form.username, form.password); const fallback = firstAccessibleRoute(adminSession.currentUser.value?.roles ?? []); await router.replace(safeInternalRedirect(route.query.redirect, fallback)) } catch (cause) { error.value = getAdminAuthMessage(cause) } finally { loading.value = false } }
</script>

<template>
  <main class="login-view">
    <div class="login-theme"><ThemeSwitcher /></div>
    <section class="login-form-side">
      <Card class="login-card">
        <div class="login-heading">
          <BrandMark :src="platformLogo" class="mb-2 h-12 max-w-full" />
          <h1 class="break-words">{{ platformName }}登录</h1>
        </div>
        <div v-if="adminSession.logoutTarget.value" class="grid gap-2">
          <Alert>本机已退出，服务端尚未确认。</Alert>
          <Button type="button" variant="outline" :disabled="retryingLogout || loading" @click="retryLogout">
            {{ retryingLogout ? '正在退出…' : '重试退出' }}
          </Button>
        </div>
        <Alert v-if="error">{{ error }}</Alert>
        <form class="admin-form" @submit.prevent="submit">
          <label for="admin-login-username">账号</label>
          <Input id="admin-login-username" v-model.trim="form.username" class="h-9" autocomplete="username" placeholder="请输入管理员账号" required :disabled="loading" />
          <label for="admin-login-password">密码</label>
          <PasswordInput id="admin-login-password" v-model="form.password" autocomplete="current-password" placeholder="请输入密码" required :disabled="loading" />
          <Button class="login-submit" type="submit" size="lg" :disabled="loading || retryingLogout || !form.username || !form.password">
            {{ loading ? '登录中…' : '登录' }}
          </Button>
        </form>
      </Card>
    </section>
  </main>
</template>
