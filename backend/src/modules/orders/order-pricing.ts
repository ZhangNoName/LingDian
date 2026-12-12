import type { OrderSource, Prisma } from '@lingdian/db';
import { isDirectCustomerOrder } from '@lingdian/contracts';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { orderPaymentRequired } from '../../config/order-payment';
import type { StoreContextResolver } from '../stores/store-context.resolver';
import type { CreateOrderDto } from './dto/create-order.dto';
import { amountToCents, centsToAmount } from './order-policy';

const checkoutPriceChanged = (source: OrderSource) => new ConflictException({
  message: '订单金额已更新，请核对后重新提交。',
  data: { reason: source === 'POS' ? 'POS_PRICE_CHANGED' : 'APP_CHECKOUT_PRICE_CHANGED' },
});

type PricedOrder = {
  orderItems: Array<Prisma.OrderItemUncheckedCreateWithoutOrderInput & { skuId: string; skuName: string; subtotal: number }>;
  stockLines: Array<{ skuId: string; quantity: number }>;
  totalAmount: number;
  paymentRequired: boolean;
  payableCents: number;
};

/** Use the same menu, selection and money rules for quotes and committed orders. */
export async function priceOrder(
  tx: Prisma.TransactionClient,
  stores: StoreContextResolver,
  storeId: string,
  body: CreateOrderDto,
  source: OrderSource,
): Promise<PricedOrder> {
  const normalizedItems = body.items.map((item) => {
    const skuId = item.skuId ?? item.sku_id;
    if (!skuId) throw new BadRequestException('sku_id cannot be empty');
    return { ...item, skuId: String(skuId) };
  });

  const store = await stores.resolveCurrentStore(tx, storeId);
  const serviceEnabled = body.orderType === 'dine_in'
    ? store.dineInEnabled
    : body.orderType === 'takeout'
      ? store.takeoutEnabled
      : store.pickupEnabled;
  if (store.status !== 'OPEN' || serviceEnabled === false) {
    throw new BadRequestException('Store is not available');
  }
  const skuIds = [...new Set(normalizedItems.map((item) => item.skuId))];
  const selectionBindings = {
    where: { isEnabled: true, group: { storeId, isActive: true } },
    select: {
      groupId: true,
      group: {
        select: { id: true, name: true, minSelect: true, maxSelect: true, isRequired: true, selectionMode: true },
      },
    },
  } as const;
  const skus = await tx.productSKU.findMany({
    where: {
      id: { in: skuIds },
      isActive: true,
      product: {
        storeId,
        ...(source === 'POS' && { category: { storeId, isVisible: true } }),
      },
    },
    select: {
      id: true, productId: true, skuName: true, price: true,
      product: { select: { name: true, status: true, selectionBindings } },
      selectionBindings,
    },
  });

  if (skus.length !== skuIds.length) {
    throw new NotFoundException('Some SKUs do not exist');
  }

  const selectionOptionIds = [...new Set(normalizedItems.flatMap((item) =>
    item.selections?.map((selection) => selection.selectionOptionId) ?? [],
  ))];
  const selectionOptions = selectionOptionIds.length
    ? await tx.selectionOption.findMany({
        where: {
          id: {
            in: selectionOptionIds,
          },
          group: { storeId, isActive: true },
          OR: [{ referencedSkuId: null }, { referencedSku: { product: { storeId } } }],
          isActive: true,
        },
        select: {
          id: true, groupId: true, name: true, priceDelta: true, optionType: true, referencedSkuId: true,
          referencedSku: {
            select: { skuName: true, isActive: true, product: { select: { storeId: true, status: true } } },
          },
        },
      })
    : [];

  if (selectionOptions.length !== selectionOptionIds.length) {
    throw new NotFoundException('Some selection options do not exist');
  }

  const skuMap = new Map(skus.map((sku) => [sku.id, sku]));
  const selectionOptionMap = new Map(
    selectionOptions.map((option) => [option.id, option]),
  );

  let totalAmountInCents = 0;
  const orderItems = [];
  const stockLines: { skuId: string; quantity: number }[] = [];

  for (const item of normalizedItems) {
    const sku = skuMap.get(item.skuId);

    if (!sku) {
      throw new NotFoundException('Some SKUs do not exist');
    }

    if (sku.product.status !== 'ACTIVE') {
      throw new BadRequestException('Product is not available');
    }

    stockLines.push({ skuId: sku.id, quantity: item.quantity });
    const allowedGroups = new Map(
      [...sku.product.selectionBindings, ...sku.selectionBindings]
        .map((binding) => [binding.groupId, binding.group] as const),
    );
    const selectionCounts = new Map<string, number>();

    const selectionSnapshots = (item.selections ?? []).map((selection) => {
      const option = selectionOptionMap.get(selection.selectionOptionId);

      if (!option) {
        throw new NotFoundException('Some selection options do not exist');
      }

      const group = allowedGroups.get(option.groupId);
      if (!group || (selection.selectionGroupId && selection.selectionGroupId !== option.groupId)) {
        throw new BadRequestException('Selection option is not available for this SKU');
      }

      const quantity = selection.quantity ?? 1;
      if (option.optionType === 'VARIANT') {
        if (!option.referencedSkuId || !option.referencedSku?.isActive || option.referencedSku.product.storeId !== storeId || option.referencedSku.product.status !== 'ACTIVE') {
          throw new BadRequestException('Selected component is not available for this store');
        }
        stockLines.push({ skuId: option.referencedSkuId, quantity: quantity * item.quantity });
      }
      selectionCounts.set(option.groupId, (selectionCounts.get(option.groupId) ?? 0) + quantity);

      return {
        selectionGroupId: option.groupId,
        selectionOptionId: option.id,
        groupNameSnapshot: group.name,
        optionNameSnapshot: option.name,
        optionType: option.optionType,
        referencedSkuId: option.referencedSkuId,
        referencedSkuName: option.referencedSku?.skuName ?? null,
        priceDelta: centsToAmount(amountToCents(option.priceDelta) * quantity),
        quantity,
      };
    });

    for (const group of allowedGroups.values()) {
      const selected = selectionCounts.get(group.id) ?? 0;
      const minimum = Math.max(group.minSelect, group.isRequired ? 1 : 0);
      if (selected < minimum || selected > group.maxSelect || (group.selectionMode === 'SINGLE' && selected > 1)) {
        throw new BadRequestException(`Invalid selection count for ${group.name}`);
      }
    }

    const unitPriceInCents = amountToCents(sku.price);
    const selectionPriceInCents = selectionSnapshots.reduce(
      (sum, selection) => sum + amountToCents(selection.priceDelta),
      0,
    );
    if (item.expectedUnitCents != null && item.expectedUnitCents !== unitPriceInCents + selectionPriceInCents) {
      throw checkoutPriceChanged(source);
    }
    const subtotalInCents = (unitPriceInCents + selectionPriceInCents) * item.quantity;
    if (subtotalInCents < 0) throw new BadRequestException('Order item subtotal cannot be negative');
    totalAmountInCents += subtotalInCents;

    orderItems.push({
      productId: sku.productId,
      skuId: sku.id,
      productName: sku.product.name,
      skuName: sku.skuName,
      unitPrice: centsToAmount(unitPriceInCents),
      quantity: item.quantity,
      subtotal: centsToAmount(subtotalInCents),
      remark: item.remark,
      selections: {
        create: selectionSnapshots,
      },
    });
  }

  const totalAmount = centsToAmount(totalAmountInCents);
  const paymentRequired = !isDirectCustomerOrder(source) || orderPaymentRequired();
  const payableCents = paymentRequired ? totalAmountInCents : 0;
  if (body.expectedPayableCents != null && body.expectedPayableCents !== payableCents) {
    throw checkoutPriceChanged(source);
  }
  return { orderItems, stockLines, totalAmount, paymentRequired, payableCents };
}
