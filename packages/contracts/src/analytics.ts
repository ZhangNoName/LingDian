export interface AnalyticsTotals {
  salesCents: number;
  paidOrders: number;
  totalOrders: number;
  refundedOrders: number;
  purchaseCents: number;
  receiptCount: number;
  manualReceipts: number;
}

export interface AnalyticsDay extends AnalyticsTotals {
  date: string;
}

export interface MerchantAnalytics {
  storeId: string;
  startAt: string;
  endAt: string;
  days: AnalyticsDay[];
  previous: AnalyticsTotals;
  products: Array<{
    productName: string;
    skuName: string | null;
    quantity: number;
    amountCents: number;
  }>;
  suppliers: Array<{
    supplierId: string;
    supplierName: string;
    receiptCount: number;
    costCents: number;
  }>;
  materials: Array<{
    itemId: string;
    itemName: string;
    unit: string;
    quantity: number;
    costCents: number;
    receiptCount: number;
  }>;
}
