<script setup lang="ts">
import { Card } from '@lingdian/console-ui/card'
import { BrandMark } from '@lingdian/console-ui/branding'
import LanguageSelect from '@/components/LanguageSelect.vue'
import { useAccountLocale } from '@/i18n/account'
import { brandingImageUrl, platformBranding } from '@/services/branding'
defineProps<{ title: string; description?: string; publicPage?: boolean }>()
const { t, locale } = useAccountLocale()
</script>
<template>
  <component
    :is="publicPage ? 'main' : 'div'"
    :class="
      publicPage ? 'flex min-h-dvh items-center justify-center bg-background px-4 py-8' : 'mx-auto w-full max-w-xl'
    "
    :lang="locale"
  >
    <Card class="w-full min-w-0 gap-0 p-5 sm:p-7" :class="publicPage ? 'max-w-md' : ''">
      <div v-if="publicPage" class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <BrandMark :src="brandingImageUrl(platformBranding?.logoUrl)" class="size-8 shrink-0" />
          <p class="min-w-0 break-words text-sm font-medium text-primary">{{ platformBranding?.name ?? t('brand') }}</p>
        </div>
        <LanguageSelect />
      </div>
      <component
        :is="publicPage ? 'h1' : 'h2'"
        class="break-words font-semibold"
        :class="publicPage ? 'text-2xl sm:text-3xl' : 'text-xl'"
      >{{ title }}</component>
      <p v-if="description" class="mt-2 text-sm leading-6 text-muted-foreground">{{ description }}</p>
      <div class="mt-6"><slot /></div>
    </Card>
  </component>
</template>
