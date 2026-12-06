<template>
  <view class="card">
    <view v-if="orderNumber" class="header">
      <text class="title">{{ orderNumber.label }}</text>
      <text class="number" selectable>{{ orderNumber.value }}</text>
      <AppActionButton variant="outline" size="small" aria-label="复制订单编号" @activate="copyOrderNumber">复制</AppActionButton>
    </view>
    <view v-for="row in visibleRows" :key="row.label" class="row">
      <text class="label">{{ row.label }}</text>
      <text class="value">{{ row.value }}</text>
    </view>
    <view v-if="additionalRows.length" class="more">
      <AppActionButton variant="outline" size="small" :aria-expanded="expanded" @activate="expanded = !expanded">
        {{ expanded ? "收起订单信息" : "更多订单信息" }}
      </AppActionButton>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import AppActionButton from "@/components/app/AppActionButton.vue";
import type { OrderInfoRow } from "@/types/order";

const props = defineProps<{ rows: OrderInfoRow[] }>();
const expanded = ref(false);
const visibleLabels = ["配送地址", "下单时间", "原料预留至", "出餐时间"];
const orderNumber = computed(() => props.rows.find((row) => row.copyable));
const infoRows = computed(() => props.rows.filter((row) => !row.copyable && row.label !== "支付方式"));
const additionalRows = computed(() => infoRows.value.filter((row) => !visibleLabels.includes(row.label)));
const visibleRows = computed(() => expanded.value ? infoRows.value : infoRows.value.filter((row) => visibleLabels.includes(row.label)));

function copyOrderNumber() {
  const data = orderNumber.value?.value;
  if (!data) return;
  uni.setClipboardData({ data, fail: () => uni.showToast({ title: "复制失败", icon: "none" }) });
}
</script>

<style scoped>
.card {
  padding: var(--ld-card-padding);
  border: var(--ld-card-border);
  border-radius: var(--ld-radius-16);
  background: var(--ld-mini-surface);
}

.header,
.row {
  display: flex;
  justify-content: space-between;
  gap: 14rpx;
}

.header {
  align-items: center;
  margin-bottom: 16rpx;
}

.title,
.label {
  flex: none;
}

.title,
.number {
  color: var(--ld-mini-text);
  font-size: var(--ld-font-base);
}

.title {
  font-weight: 750;
}

.number {
  min-width: 0;
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  text-align: right;
  overflow-wrap: anywhere;
}

.row {
  align-items: baseline;
  padding: 12rpx 0;
  border-top: var(--ld-card-border);
  font-size: var(--ld-font-sm);
}

.label {
  color: var(--ld-mini-text-muted);
}

.value {
  min-width: 0;
  color: var(--ld-mini-text);
  text-align: right;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.more {
  display: flex;
  justify-content: flex-end;
  padding-top: 10rpx;
}
</style>
