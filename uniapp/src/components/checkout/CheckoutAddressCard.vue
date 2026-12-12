<template>
  <view class="card" role="button" tabindex="0" @keydown.enter="$emit('manage')" @keydown.space.prevent="$emit('manage')" @tap="$emit('manage')">
    <view v-if="address" class="address-content">
      <view class="title-row">
        <text class="title">配送至</text>
        <view class="manage"><text>更换</text><AppIcon name="next" :size="26" tone="primary" /></view>
      </view>
      <text class="address">{{ fullAddress }}</text>
      <text class="recipient">{{ address.recipientName }}　{{ address.phoneNumber }}</text>
    </view>
    <view v-else class="title-row">
      <text class="title" :role="issue ? 'alert' : undefined">{{ issue || '请选择收货地址' }}</text>
      <AppIcon name="next" :size="26" tone="primary" />
    </view>
  </view>
</template>

<script setup lang="ts">
import type { UserAddress } from "@lingdian/contracts";
import AppIcon from "@/components/app/AppIcon.vue";
import { computed } from "vue";
import { formatAddress } from "@/services/addresses";

const props = defineProps<{
  address?: UserAddress;
  issue?: string;
}>();

defineEmits<{
  (event: "manage"): void;
}>();

const fullAddress = computed(() => props.address ? formatAddress(props.address) : "");
</script>

<style scoped>
.card {
  margin: 0 var(--ld-page-padding, 24rpx) var(--ld-page-padding, 24rpx);
  padding: var(--ld-card-padding, 24rpx);
  border-radius: var(--ld-radius-16, 16px);
  background: #ffffff;
  box-shadow: var(--ld-mini-shadow-card);
}

.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.title,
.address,
.recipient {
  display: block;
}

.title {
  color: var(--ld-mini-text);
  font-size: 28rpx;
  font-weight: 900;
}


.manage {
  display: flex;
  align-items: center;
  color: var(--ld-mini-primary);
  font-size: 24rpx;
  font-weight: 800;
}

.address {
  margin-top: 18rpx;
  color: var(--ld-mini-text);
  font-size: 30rpx;
  font-weight: 900;
  line-height: 1.45;
}

.recipient {
  margin-top: 10rpx;
  color: #666666;
  font-size: 24rpx;
}
</style>
