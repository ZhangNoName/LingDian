<template>
  <view class="card" :class="'order-' + order.status">
    <navigator
      class="order-link"
      hover-class="order-link-pressed"
      :url="'/pages/order-detail/order-detail?id=' + encodeURIComponent(order.id)"
      :aria-label="order.storeName + '，' + formatOrderStatus(order) + '，查看订单详情'"
    >
      <view class="title-row">
        <text class="store">{{ order.storeName }}</text>
        <view class="status-wrap">
          <text class="status">{{ formatOrderStatus(order) }}</text>
          <AppIcon name="next" :size="24" tone="muted" />
        </view>
      </view>
      <view class="meta">
        <text>{{ serviceModeLabel }}</text>
        <text>{{ formatOrderTime(order.createdAt) }}</text>
      </view>
      <view class="body">
        <view class="products">
          <view v-for="item in order.productSummary.slice(0, 2)" :key="item.id" class="product">
            <text class="product-name">{{ item.name }}</text>
            <text class="quantity">×{{ item.quantity }}</text>
          </view>
          <text v-if="order.productSummary.length > 2" class="more-products">另有 {{ order.productSummary.length - 2 }} 项</text>
          <text v-if="order.productSummary.length === 0" class="more-products">查看商品明细</text>
        </view>
        <view class="summary">
          <text class="price">¥{{ formatAmount(order.totalAmount) }}</text>
          <text class="count">共 {{ order.itemCount }} 件</text>
        </view>
      </view>
    </navigator>

    <view v-if="showPickupCode || order.status === 'finished'" class="footer">
      <view v-if="showPickupCode" class="pickup-strip">
        <text class="pickup-label">{{ order.pickupCodeLabel }}</text>
        <text class="pickup-code">{{ order.pickupCardCode }}</text>
      </view>
      <AppActionButton v-if="order.status === 'finished'" size="small" @activate="$emit('reorder')">再来一单</AppActionButton>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import AppActionButton from "@/components/app/AppActionButton.vue";
import AppIcon from "@/components/app/AppIcon.vue";
import type { OrderSummary } from "@/types/order";
import { formatAmount } from "@/utils/money";
import { formatOrderStatus, formatOrderTime } from "@/utils/order-presentation";

const props = defineProps<{ order: OrderSummary }>();
defineEmits<{ (event: "reorder"): void }>();

const serviceModeLabel = computed(() => ({
  dineIn: "堂食",
  takeaway: "自取",
  delivery: "配送",
})[props.order.serviceMode]);

const showPickupCode = computed(() => Boolean(props.order.pickupCardCode) && props.order.status !== "finished");
</script>

<style scoped>
.card {
  --order-status-color: var(--ld-mini-text-muted);
  margin: 0 var(--ld-page-padding);
  border-radius: var(--ld-radius-16);
  border: var(--ld-card-border);
  background: var(--ld-mini-surface);
}

.order-pendingPay, .order-making, .order-refunding {
  --order-status-color: var(--ld-mini-warning-text);
}

.order-ready, .order-failed {
  --order-status-color: var(--ld-mini-primary-pressed);
}

.order-paid {
  --order-status-color: var(--ld-mini-info-text);
}

.order-link {
  display: block;
  padding: var(--ld-card-padding);
  border-radius: var(--ld-radius-16);
}

.order-link-pressed {
  background: var(--ld-mini-bg);
}

.title-row,
.status-wrap,
.meta,
.body,
.product {
  display: flex;
  align-items: center;
}

.title-row {
  justify-content: space-between;
  gap: 16rpx;
}

.store {
  min-width: 0;
  color: var(--ld-mini-text);
  font-size: var(--ld-font-md);
  font-weight: 750;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.status-wrap {
  flex: none;
  gap: 4rpx;
  color: var(--order-status-color);
  font-size: var(--ld-font-sm);
  font-weight: 650;
}

.meta {
  flex-wrap: wrap;
  gap: 4rpx 20rpx;
  margin-top: 10rpx;
  color: var(--ld-mini-text-muted);
  font-size: var(--ld-font-sm);
}

.body {
  justify-content: space-between;
  gap: 24rpx;
  margin-top: 24rpx;
}

.products {
  display: grid;
  min-width: 0;
  gap: 8rpx;
}

.product {
  min-width: 0;
  gap: 12rpx;
  color: var(--ld-mini-text);
  font-size: var(--ld-font-base);
}

.product-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quantity,
.count,
.more-products {
  color: var(--ld-mini-text-muted);
  font-size: var(--ld-font-sm);
}

.quantity {
  flex: none;
}

.summary {
  flex: none;
  text-align: right;
}

.price,
.count {
  display: block;
}

.price {
  color: var(--ld-mini-text);
  font-size: var(--ld-font-price);
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.footer {
  display: flex;
  justify-content: flex-end;
  margin: 0 var(--ld-card-padding);
  padding: 16rpx 0;
  border-top: var(--ld-card-border);
}

.pickup-strip {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 10rpx 16rpx;
  border-radius: var(--ld-radius-8);
  background: var(--ld-mini-primary-soft);
  color: var(--ld-mini-primary-pressed);
}

.pickup-label {
  flex: none;
  font-size: var(--ld-font-sm);
}

.pickup-code {
  min-width: 0;
  font-size: var(--ld-font-md);
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  text-align: right;
  overflow-wrap: anywhere;
}
</style>
