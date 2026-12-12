/** Prices in POS requests and quotes are integer CNY cents, including options. */
export type PosQuoteItem = {
  skuId: string;
  quantity: number;
  selections?: Array<{
    selectionGroupId?: string;
    selectionOptionId: string;
    quantity?: number;
  }>;
  remark?: string;
};

export type PosQuoteInput = {
  orderType: 'dine_in' | 'pickup';
  items: PosQuoteItem[];
};

/** Quote rows preserve request order, including repeated SKUs with different modifiers. */
export type PosQuote = {
  payableCents: number;
  items: Array<{
    skuId: string;
    productName: string;
    skuName: string;
    quantity: number;
    unitCents: number;
    subtotalCents: number;
  }>;
};

export type PosOrderInput = {
  clientRequestId: string;
  orderType: PosQuoteInput['orderType'];
  items: Array<PosQuoteItem & { expectedUnitCents: number }>;
  expectedPayableCents: number;
  remark?: string;
};
