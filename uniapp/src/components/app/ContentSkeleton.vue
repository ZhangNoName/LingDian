<template>
  <view class="content-skeleton" role="status" :aria-label="label">
    <view v-if="variant === 'product'" class="skeleton-stack" aria-hidden="true">
      <SkeletonBox class="skeleton-hero" radius="lg" />
      <view class="skeleton-card skeleton-stack">
        <SkeletonBox class="skeleton-title" />
        <SkeletonBox class="skeleton-line" />
        <SkeletonBox class="skeleton-short" />
      </view>
    </view>
    <view v-else class="skeleton-stack" :class="{ 'skeleton-grid': variant === 'tiles' || variant === 'products' }" aria-hidden="true">
      <view v-for="index in count" :key="index" class="skeleton-card" :class="{ 'skeleton-row': variant === 'menu' || variant === 'profile' }">
        <SkeletonBox v-if="variant === 'menu'" class="skeleton-thumbnail" radius="lg" />
        <SkeletonBox v-if="variant === 'profile'" class="skeleton-thumbnail" radius="round" />
        <view class="skeleton-copy skeleton-stack">
          <SkeletonBox v-if="variant === 'products'" class="skeleton-cover" />
          <SkeletonBox class="skeleton-title" />
          <SkeletonBox class="skeleton-line" />
          <SkeletonBox v-if="variant === 'detail'" class="skeleton-short" />
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import SkeletonBox from './SkeletonBox.vue';

withDefaults(defineProps<{
  label: string;
  variant?: 'cards' | 'detail' | 'menu' | 'product' | 'products' | 'profile' | 'tiles';
  count?: number;
}>(), { variant: 'cards', count: 3 });
</script>

<style scoped>
.content-skeleton, .skeleton-copy { min-width: 0; }
.skeleton-stack { display: grid; gap: 16rpx; }
.skeleton-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.skeleton-card { padding: var(--ld-card-padding, 24rpx); border-radius: var(--ld-radius-16, 16px); background: var(--ld-mini-surface); }
.skeleton-row { display: flex; align-items: center; gap: 20rpx; }
.skeleton-copy { flex: 1; }
.skeleton-title { width: 45%; height: 26rpx; }
.skeleton-line { width: 76%; height: 20rpx; }
.skeleton-short { width: 58%; height: 20rpx; }
.skeleton-thumbnail { flex: none; width: 108rpx; height: 108rpx; }
.skeleton-cover { height: 148rpx; }
.skeleton-hero { height: 376rpx; margin: 0 var(--ld-page-padding, 24rpx); }
</style>
