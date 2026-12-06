import type { OrderSource, OrderSummary } from "@/types/order";

export function formatOrderStatus({ status, serviceMode }: Pick<OrderSummary, "status" | "serviceMode">): string {
  const labels: Record<OrderSummary["status"], string> = {
    pendingPay: "待支付",
    paid: "已支付",
    making: "制作中",
    ready: serviceMode === "delivery" ? "待配送" : "待取餐",
    finished: "已完成",
    cancelled: "已取消",
    failed: "订单失败",
    timedOut: "已超时",
    refunding: "退款中",
    refunded: "已退款",
    unknown: "状态待刷新",
  };
  return labels[status];
}

const orderSourceLabels: Record<OrderSource, string> = {
  MINIAPP: "小程序",
  APP: "零点 App",
  MEITUAN_WAIMAI: "美团外卖",
  JD_DAOJIA: "京东到家",
  POS: "收银台",
  MANUAL: "人工录单",
};

export function formatOrderSource(source: OrderSource | string | null | undefined): string {
  if (!source) return "历史订单";
  return orderSourceLabels[source as OrderSource] ?? source;
}

export function resolvePickupCode(orderNo: string, pickupCode: string | null | undefined): string {
  return pickupCode?.trim() || orderNo;
}

export function formatOrderTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day} ${hours}:${minutes}`;
}
