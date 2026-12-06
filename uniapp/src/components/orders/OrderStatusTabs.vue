<template>
  <view class="tabs" role="tablist" aria-label="订单分类">
    <view
      v-for="tab in tabs"
      :key="tab.id"
      class="tab"
      :class="{ active: active === tab.id }"
      role="tab"
      tabindex="0"
      :aria-selected="active === tab.id"
      @keydown.enter="$emit('change', tab.id)"
      @keydown.space.prevent="$emit('change', tab.id)"
      @tap="$emit('change', tab.id)"
    >{{ tab.label }}</view>
  </view>
</template>

<script setup lang="ts">
import type { OrderListTab } from "@/types/order";

defineProps<{ active: OrderListTab }>();
defineEmits<{ (event: "change", tab: OrderListTab): void }>();

const tabs: { id: OrderListTab; label: string }[] = [
  { id: "all", label: "全部订单" },
  { id: "current", label: "当前订单" },
  { id: "history", label: "历史订单" },
];
</script>

<style scoped>
.tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  padding: 0 var(--ld-page-padding);
  border-bottom: var(--ld-card-border);
  background: var(--ld-mini-surface);
  color: var(--ld-mini-text-muted);
  text-align: center;
  font-size: var(--ld-font-md);
  font-weight: 600;
}

.tab {
  position: relative;
  line-height: 88rpx;
  cursor: pointer;
}

.tab.active {
  color: var(--ld-mini-primary-pressed);
  font-weight: 750;
}

.tab.active::after {
  position: absolute;
  right: 50%;
  bottom: 0;
  width: 56rpx;
  height: 5rpx;
  transform: translateX(50%);
  border-radius: 4rpx 4rpx 0 0;
  background: var(--ld-mini-primary);
  content: "";
}
</style>
