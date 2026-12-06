<template>
  <view class="card">
    <view class="store">
      <AppIcon name="location" :size="32" tone="primary" />
      <view class="store-info">
        <text class="store-name">{{ detail.storeName }}</text>
        <text v-if="detail.storeAddress" class="store-address">{{ detail.storeAddress }}</text>
      </view>
    </view>

    <view class="goods">
      <view class="section-heading">
        <text class="section-title">商品明细</text>
        <text class="secondary">共 {{ detail.itemCount }} 件</text>
      </view>
      <view v-for="item in visibleItems" :key="item.id" class="item">
        <image v-if="item.imageUrl" class="image" :src="item.imageUrl" mode="aspectFit" />
        <view class="item-info">
          <view class="item-heading">
            <text class="name">{{ item.name }}</text>
            <text class="price">¥{{ formatAmount(item.subtotal) }}</text>
          </view>
          <text class="secondary item-line">×{{ item.quantity }}</text>
          <text v-if="item.tag" class="secondary item-line">{{ item.tag }}</text>
          <text v-for="(spec, index) in item.specs" :key="index" class="secondary item-line">{{ spec }}</text>
        </view>
      </view>
      <view v-if="detail.items.length > previewLimit" class="goods-action">
        <AppActionButton variant="outline" size="small" :aria-expanded="showAll" @activate="showAll = !showAll">
          {{ showAll ? "收起商品" : `展开其余 ${detail.items.length - previewLimit} 项商品` }}
        </AppActionButton>
      </view>
    </view>

    <view class="payment">
      <view class="section-heading">
        <text class="section-title">{{ totalLabel }}</text>
        <text class="total-price">¥{{ formatAmount(detail.totalAmount) }}</text>
      </view>
      <view v-if="detail.items.length || detail.paymentRequired" class="breakdown">
        <view v-if="detail.items.length" class="amount-row">
          <text>商品金额</text>
          <text>¥{{ formatAmount(detail.goodsAmount) }}</text>
        </view>
        <view v-if="detail.discountAmount > 0" class="amount-row">
          <text>{{ detail.discountTitle }}</text>
          <text class="discount">−¥{{ formatAmount(detail.discountAmount) }}</text>
        </view>
        <view v-if="detail.paymentRequired" class="amount-row">
          <text>支付方式</text>
          <text>{{ detail.paymentMethod }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import AppActionButton from "@/components/app/AppActionButton.vue";
import AppIcon from "@/components/app/AppIcon.vue";
import type { OrderDetail } from "@/types/order";
import { formatAmount } from "@/utils/money";

const props = defineProps<{ detail: OrderDetail }>();
const previewLimit = 3;
const showAll = ref(false);
const visibleItems = computed(() => showAll.value ? props.detail.items : props.detail.items.slice(0, previewLimit));
const totalLabel = computed(() => {
  const { paidAt, paymentRequired, status } = props.detail;
  if (!paymentRequired) return "合计";
  if (status === "pendingPay") return "应付";
  if (paidAt && ["paid", "making", "ready", "finished"].includes(status)) return "实付";
  return "订单金额";
});
</script>

<style scoped>
.card {
  padding: var(--ld-card-padding);
  border: var(--ld-card-border);
  border-radius: var(--ld-radius-16);
  background: var(--ld-mini-surface);
}

.store,
.section-heading,
.item,
.item-heading,
.amount-row {
  display: flex;
  gap: 16rpx;
}

.store {
  align-items: flex-start;
}

.store-info,
.item-info {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.store-name,
.store-address,
.item-line {
  display: block;
}

.store-name,
.section-title,
.name {
  color: var(--ld-mini-text);
  font-size: var(--ld-font-md);
  font-weight: 750;
}

.store-address {
  margin-top: 8rpx;
}

.store-address,
.secondary {
  color: var(--ld-mini-text-muted);
  font-size: var(--ld-font-sm);
}

.goods,
.payment {
  margin-top: 24rpx;
  padding-top: 24rpx;
  border-top: var(--ld-card-border);
}

.section-heading,
.item-heading,
.amount-row {
  align-items: baseline;
  justify-content: space-between;
}

.item {
  align-items: flex-start;
  margin-top: 22rpx;
}

.image {
  flex: none;
  width: 104rpx;
  height: 80rpx;
  border-radius: var(--ld-radius-8);
}

.name {
  min-width: 0;
  font-size: var(--ld-font-base);
  font-weight: 650;
}

.item-line {
  margin-top: 6rpx;
  line-height: 1.4;
}

.price,
.total-price {
  flex: none;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.price {
  color: var(--ld-mini-text);
  font-size: var(--ld-font-base);
}

.total-price,
.discount {
  color: var(--ld-mini-primary-pressed);
}

.total-price {
  font-size: var(--ld-font-price-lg);
}

.goods-action {
  display: flex;
  justify-content: center;
  margin-top: 20rpx;
}

.breakdown {
  display: grid;
  gap: 12rpx;
  margin-top: 16rpx;
  padding: 16rpx;
  border-radius: var(--ld-radius-8);
  background: var(--ld-mini-bg);
  color: var(--ld-mini-text-muted);
  font-size: var(--ld-font-sm);
}
</style>
