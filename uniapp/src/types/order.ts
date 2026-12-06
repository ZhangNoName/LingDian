import type { OrderSource } from "@lingdian/contracts";
import type { CartItem } from "./cart";
import type { ServiceMode, StoreSummary } from "./store";

export type OrderStatus =
  | "pendingPay"
  | "paid"
  | "making"
  | "ready"
  | "finished"
  | "cancelled"
  | "failed"
  | "timedOut"
  | "refunding"
  | "refunded"
  | "unknown";

export type { OrderSource };
export type OrderListTab = "all" | "current" | "history";

export type OrderSummary = {
  id: string;
  orderNo: string;
  orderSource: OrderSource | string | null;
  pickupCode: string;
  pickupCodeLabel: "取餐码" | "订单码";
  pickupCardCode?: string;
  pickupBusinessDate: string | null;
  storeName: string;
  serviceMode: ServiceMode;
  status: OrderStatus;
  createdAt: string;
  totalAmount: number;
  itemCount: number;
  productSummary: { id: string; name: string; quantity: number }[];
};

export type OrderDetailItem = {
  id: string;
  name: string;
  imageUrl: string | null;
  quantity: number;
  subtotal: number;
  tag?: string;
  specs?: string[];
};

export type OrderInfoRow = {
  label: string;
  value: string;
  copyable?: boolean;
};

export type OrderDetail = OrderSummary & {
  storeAddress: string | null;
  rewardPoints?: number;
  goodsAmount: number;
  discountTitle: string;
  discountAmount: number;
  expectedTime: string | null;
  servedAt: string | null;
  paymentMethod: string;
  paymentRequired: boolean;
  paidAt: string | null;
  paymentChannel?: string;
  remark: string;
  items: OrderDetailItem[];
  infoRows: OrderInfoRow[];
};

export type OrderAmount = {
  goodsAmount: number;
  discountAmount: number;
  couponAmount: number;
  payableAmount: number;
};

export type AddOnProduct = {
  id: string;
  name: string;
  imageUrl: string;
  price: number;
  originalPrice: number;
  saveText: string;
};

export type CheckoutViewModel = {
  store: StoreSummary;
  serviceMode: ServiceMode;
  pickupTimeText: string;
  items: CartItem[];
  addOns: AddOnProduct[];
  amount: OrderAmount;
};
