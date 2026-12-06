<template>
  <Layout :show-tab-bar="false">
    <template #header>
      <AppNavBar :title="statusTitle" show-back @back="goBack" />
    </template>

    <view class="detail-content">
      <view v-if="loadError" class="empty" role="alert">
        <text>{{ loadError }}</text>
        <AppActionButton size="small" variant="outline" @activate="loadDetail">重试</AppActionButton>
      </view>
      <template v-else-if="detail">
        <view v-if="pickupCardCode || statusHint || pickupSubscription" class="status-card">
          <view v-if="pickupCardCode" class="pickup-heading">
            <text class="pickup-label">{{ detail.pickupCodeLabel }}</text>
            <text class="pickup-code" :class="{ 'pickup-code-long': pickupCardCode.length > 11 }" selectable>{{ pickupCardCode }}</text>
          </view>
          <view v-if="pickupCardCode && detail.expectedTime && detail.serviceMode !== 'delivery'" class="pickup-time">
            <text>预计取餐时间</text>
            <text class="time-value">{{ formatOrderTime(detail.expectedTime) }}</text>
          </view>
          <text v-if="statusHint" class="status-hint">{{ statusHint }}</text>
          <view v-if="pickupSubscription" class="pickup-subscription">
            <text v-if="pickupSubscription.subscribed" role="status" class="status-hint">已订阅取餐提醒</text>
            <AppActionButton v-else variant="outline" size="small" :loading="subscribing" @activate="subscribePickup">
              订阅取餐提醒
            </AppActionButton>
          </view>
        </view>

        <OrderDetailGoodsCard :key="detail.id" :detail="detail" />
        <OrderInfoCard :key="detail.id + '-info'" :rows="infoRows" />
        <view v-if="detail.rewardPoints != null" class="reward">
          <text>本单获得积分</text>
          <text class="reward-points">{{ detail.rewardPoints }}</text>
        </view>
      </template>

      <ContentSkeleton v-else label="正在加载订单详情…" variant="detail" />
    </view>

    <template #footer>
      <view v-if="canReorder" class="bottom">
        <AppActionButton @activate="goMenu">再来一单</AppActionButton>
      </view>
    </template>
  </Layout>
</template>

<script setup lang="ts">
import AppActionButton from "@/components/app/AppActionButton.vue";
import { computed, ref, watch } from "vue";
import { onLoad, onShow, onHide } from "@dcloudio/uni-app";
import AppNavBar from "@/components/app/AppNavBar.vue";
import ContentSkeleton from "@/components/app/ContentSkeleton.vue";
import Layout from "@/layout/layout.vue";
import OrderDetailGoodsCard from "@/components/orders/OrderDetailGoodsCard.vue";
import OrderInfoCard from "@/components/orders/OrderInfoCard.vue";
import { fetchOrderDetail } from "@/services/orders";
import { customerAuth } from "@/services/auth";
import { navigateBackOrRedirect, requireCustomerAuth } from "@/services/auth-navigation";
import type { OrderDetail, OrderInfoRow } from "@/types/order";
import { formatOrderStatus, formatOrderTime } from "@/utils/order-presentation";
import { miniProgramAuthProvider } from "@/config/platform";
import type { OrderPickupSubscription } from "@lingdian/contracts";
import { getPickupSubscription, subscribeToPickup } from "@/services/pickup-notification";

const detail = ref<OrderDetail | null>(null);
const pickupSubscription = ref<OrderPickupSubscription | null>(null);
const subscribing = ref(false);
const statusHint = computed(() => {
  if (detail.value?.pickupCardCode && detail.value.status === "ready" && detail.value.serviceMode !== "delivery") {
    return "请向店员出示取餐码。";
  }
  if (detail.value?.status !== "pendingPay") return "";
  return detail.value.paymentChannel === "CASH"
    ? "请线下付款。门店确认收款后会更新订单状态。"
    : "请联系门店核对付款状态。";
});

const statusTitle = computed(() => {
  const order = detail.value;
  if (!order) return "订单详情";
  if (order.status === "pendingPay" && order.paymentChannel === "CASH") return "待线下付款";
  return formatOrderStatus(order);
});
const pickupCardCode = computed(() => detail.value?.status === "finished" ? undefined : detail.value?.pickupCardCode);
const infoRows = computed<OrderInfoRow[]>(() => {
  const order = detail.value;
  if (!order) return [];
  if (order.pickupCardCode && !pickupCardCode.value) {
    return [...order.infoRows, { label: order.pickupCodeLabel, value: order.pickupCardCode }];
  }
  return order.infoRows;
});

const orderId = ref("");
let fromCheckout = false;
const loadError = ref("");
const canReorder = computed(() => !loadError.value && detail.value?.status === "finished");
const loading = ref(false);
let sequence = 0;
let detailSession: number | undefined;

watch(() => customerAuth.getUser()?.userId, () => {
  detail.value = null;
  pickupSubscription.value = null;
});

onLoad((query) => {
  orderId.value = typeof query?.id === "string" ? query.id : "";
  fromCheckout = query?.from === "checkout";
});
onShow(() => { void loadDetail(); });
onHide(() => { sequence++; loading.value = false; });

async function loadDetail() {
  if (loading.value) return;
  if (!customerAuth.isSignedIn() || detailSession !== customerAuth.getSessionVersion()) {
    detail.value = null;
    pickupSubscription.value = null;
  }
  const current = ++sequence;
  loading.value = true;
  loadError.value = "";
  try {
    if (!orderId.value) throw new Error("缺少订单编号");
    if (!(await requireCustomerAuth()) || current !== sequence) return;
    const session = customerAuth.getSessionVersion();
    const result = await fetchOrderDetail(orderId.value);
    if (current !== sequence || session !== customerAuth.getSessionVersion()) return;
    detail.value = result;
    detailSession = session;
    if (miniProgramAuthProvider() === "WECHAT" && result.serviceMode !== "delivery" &&
        result.orderSource === "MINIAPP" && result.pickupCardCode &&
        ["pendingPay", "paid", "making", "ready"].includes(result.status)) {
      void getPickupSubscription(result.id).then(subscription => {
        if (current === sequence && session === customerAuth.getSessionVersion() && !pickupSubscription.value?.subscribed) {
          pickupSubscription.value = subscription;
        }
      }).catch(() => undefined);
    } else {
      pickupSubscription.value = null;
    }
  } catch (error) {
    if (current === sequence) {
      if (detailSession !== customerAuth.getSessionVersion()) detail.value = null;
      const message = error instanceof Error ? error.message : "订单加载失败";
      if (detail.value) uni.showToast({ title: message, icon: "none" });
      else loadError.value = message;
    }
  } finally {
    if (current === sequence) loading.value = false;
  }
}

async function subscribePickup() {
  const order = detail.value;
  const subscription = pickupSubscription.value;
  if (!order || !subscription || subscription.subscribed || subscribing.value) return;
  subscribing.value = true;
  try {
    const result = await subscribeToPickup(order.id, subscription.template_id);
    if (result && detail.value?.id === order.id && detailSession === customerAuth.getSessionVersion()) {
      pickupSubscription.value = result;
    }
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : "取餐提醒订阅失败，请重试", icon: "none" });
  } finally {
    subscribing.value = false;
  }
}

function goBack() {
  if (fromCheckout) uni.reLaunch({ url: "/pages/his/his" });
  else navigateBackOrRedirect("/pages/his/his");
}

function goMenu() {
  uni.redirectTo({ url: "/pages/order/order" });
}
</script>

<style scoped>
.detail-content {
  display: grid;
  gap: 16rpx;
  padding: var(--ld-page-padding) var(--ld-page-padding) var(--ld-page-bottom-safe);
}

.status-card {
  display: grid;
  justify-items: start;
  gap: 18rpx;
}

.status-card,
.reward {
  padding: var(--ld-card-padding);
  border: var(--ld-card-border);
  border-radius: var(--ld-radius-16);
  background: var(--ld-mini-surface);
}

.pickup-heading {
  width: 100%;
  padding-left: 20rpx;
  border-left: 6rpx solid var(--ld-mini-primary);
}

.pickup-label,
.pickup-code,
.status-hint {
  display: block;
}

.pickup-label {
  color: var(--ld-mini-text);
  font-size: var(--ld-font-md);
  font-weight: 650;
}

.pickup-code {
  margin-top: 4rpx;
  color: var(--ld-mini-text);
  font-size: 78rpx;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: 2rpx;
  line-height: 1.15;
  overflow-wrap: anywhere;
}

.pickup-code-long {
  font-size: 56rpx;
  letter-spacing: 0;
}

.pickup-time {
  display: grid;
  gap: 6rpx;
  color: var(--ld-mini-text-muted);
  font-size: var(--ld-font-sm);
}

.time-value {
  color: var(--ld-mini-text);
  font-size: var(--ld-font-md);
  font-weight: 650;
}

.status-hint {
  color: var(--ld-mini-text-muted);
  font-size: var(--ld-font-base);
  line-height: 1.5;
}

.reward {
  display: flex;
  justify-content: space-between;
  gap: 16rpx;
  color: var(--ld-mini-text);
  font-size: var(--ld-font-base);
}

.reward-points {
  color: var(--ld-mini-primary-pressed);
  font-weight: 750;
}

.empty {
  display: grid;
  min-height: 320rpx;
  align-content: center;
  justify-items: center;
  gap: 16rpx;
  color: var(--ld-mini-text-muted);
  text-align: center;
  font-size: var(--ld-font-md);
}

.bottom {
  display: flex;
  justify-content: flex-end;
  padding: 14rpx var(--ld-page-padding) calc(14rpx + env(safe-area-inset-bottom));
  border-top: var(--ld-card-border);
  background: var(--ld-mini-surface);
}
</style>
