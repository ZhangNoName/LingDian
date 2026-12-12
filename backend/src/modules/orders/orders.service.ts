import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { priceOrder } from './order-pricing';
import { posAttempt, type PosAttempt } from './pos-attempt';
import {
  OrderSource,
  Prisma,
} from '@lingdian/db';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { AddressesService } from '../addresses/addresses.service';
import { isDirectCustomerOrder, type PosOrderInput, type PosQuote, type PosQuoteInput, type UserAddress } from '@lingdian/contracts';
import { IntegrationOutboxService } from '../integrations/integration-outbox.service';
import { StoreContextResolver } from '../stores/store-context.resolver';
import { OrderStockService } from '../inventory/order-stock.service';
import { allocatePickupCode } from './pickup-code.service';
import {
  amountToCents,
  assertManualOrderTransition,
  BLOCKING_ORDER_PAYMENT_STATUSES,
  formatDeliveryAddress,
  isDeletableOrderStatus,
  isPendingPaymentTermination,
  ORDER_TYPE_BY_API_VALUE,
  orderStatusTimestampPatch,
  PAYMENT_CHANNEL_BY_API_VALUE,
} from './order-policy';
import { mapOrderDetail, ORDER_DETAIL_INCLUDE, type OrderDetailRecord } from './order-presenter';
import { OrdersQueryService, type OrderScope } from './orders-query.service';
import { LocalPrintersService } from '../local-printers/local-printers.service';
import { OrderPickupNotificationService } from './order-pickup-notification.service';

const NOOP_INTEGRATION_OUTBOX = {
  enqueueOrderCreated: async () => undefined,
  kick: () => undefined,
} as Pick<IntegrationOutboxService, 'enqueueOrderCreated' | 'kick'>;

const checkoutAddressChanged = () => new ConflictException({
  message: '收货地址已更新，请核对后重新提交。',
  data: { reason: 'APP_CHECKOUT_ADDRESS_CHANGED' },
});

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly addresses: AddressesService,
    private readonly stores: StoreContextResolver,
    private readonly queries: OrdersQueryService,
    private readonly stock: OrderStockService,
    private readonly integrationOutbox: IntegrationOutboxService = NOOP_INTEGRATION_OUTBOX as IntegrationOutboxService,
    @Optional() private readonly pickupNotifications?: OrderPickupNotificationService,
    private readonly localPrinters?: LocalPrintersService,
  ) {}

  async quotePosOrder(storeId: string, body: PosQuoteInput): Promise<PosQuote> {
    const { orderItems, payableCents } = await priceOrder(this.prisma, this.stores, storeId, body, 'POS');
    return {
      payableCents,
      items: orderItems.map(({ skuId, productName, skuName, quantity, subtotal }) => {
        const subtotalCents = amountToCents(subtotal);
        return { skuId, productName, skuName, quantity, unitCents: subtotalCents / quantity, subtotalCents };
      }),
    };
  }

  createPosOrder(storeId: string, body: PosOrderInput, operatorId: string) {
    return this.checkout({ ...body, storeId, paymentChannel: 'cash' }, 'POS', undefined, posAttempt(storeId, body, operatorId));
  }

  createOrder(
    body: CreateOrderDto,
    customerUserId?: string,
    orderSource: Exclude<OrderSource, 'POS'> = OrderSource.MINIAPP,
  ) {
    return this.checkout(body, orderSource, customerUserId);
  }

  private async checkout(
    body: CreateOrderDto,
    orderSource: OrderSource,
    customerUserId?: string,
    pos?: PosAttempt,
  ) {
    const storeId = this.stores.resolveRequestedStoreId(body.storeId);
    const findDuplicate = (client: Prisma.TransactionClient) => pos
      ? pos.findPrevious(client)
      : this.findIdempotentOrder(client, storeId, customerUserId, body.clientRequestId);
    if (!pos) {
      const existingOrder = await findDuplicate(this.prisma);
      if (existingOrder) return mapOrderDetail(existingOrder);
    }
    const directCustomerOrder = isDirectCustomerOrder(orderSource);
    if (directCustomerOrder && body.paymentChannel && body.paymentChannel !== 'cash') {
      throw new BadRequestException(orderSource === 'APP' ? 'App 订单仅支持线下支付。' : '小程序订单仅支持线下支付。');
    }

    const addressRevision = directCustomerOrder ? body.expectedAddressUpdatedAt : undefined;
    const attemptUserId = (orderSource === 'APP' || addressRevision) && body.clientRequestId ? customerUserId : undefined;
    const initialDelivery = attemptUserId ? undefined : await this.resolveDelivery(body, customerUserId, addressRevision);
    const result = await this.prisma.$transaction(async (tx) => {
      if (attemptUserId) {
        // A retry waits for the previous checkout to commit before it checks inventory and availability.
        await tx.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id = ${attemptUserId} FOR UPDATE`);
      }
      const duplicateOrder = await findDuplicate(tx);
      if (duplicateOrder) return mapOrderDetail(duplicateOrder);

      const delivery = attemptUserId ? await this.resolveDelivery(body, attemptUserId, addressRevision, tx) : initialDelivery;
      const customer = pos ? { name: '到店顾客', mobile: '' } : await this.resolveCustomer(tx, body, customerUserId, delivery?.address);
      const { orderItems, stockLines, totalAmount, paymentRequired } = await priceOrder(
        tx, this.stores, storeId, body, orderSource,
      );
      const initialStatus = paymentRequired ? 'PENDING_PAYMENT' : 'PREPARING';
      const pickup = await allocatePickupCode(tx, { storeId, orderSource });
      const order = await tx.order.create({
        data: {
          orderNo: pos?.orderNo ?? `LD${Date.now()}${randomBytes(4).toString('hex').toUpperCase()}`,
          storeId,
          orderSource,
          pickupCode: pickup.pickupCode,
          pickupBusinessDate: pickup.pickupBusinessDate,
          customerUserId,
          clientRequestId: pos?.fingerprint ?? (customerUserId ? body.clientRequestId : undefined),
          customerName: customer.name,
          customerMobile: customer.mobile,
          deliveryAddress: delivery?.snapshot,
          orderType: ORDER_TYPE_BY_API_VALUE[body.orderType],
          paymentRequired,
          paymentChannel: !paymentRequired ? 'OTHER' : body.paymentChannel
            ? PAYMENT_CHANNEL_BY_API_VALUE[body.paymentChannel]
            : 'CASH',
          status: initialStatus,
          totalAmount,
          payableAmount: paymentRequired ? totalAmount : 0,
          remark: body.remark,
          items: {
            create: orderItems,
          },
          statusLogs: {
            create: [
              {
                fromStatus: null,
                toStatus: 'CREATING',
                operatorName: pos?.operatorId,
                note: 'Order created',
              },
              {
                fromStatus: 'CREATING',
                toStatus: initialStatus,
                note: paymentRequired ? 'Waiting for payment' : 'Order accepted for preparation',
              },
            ],
          },
        },
        include: ORDER_DETAIL_INCLUDE,
      });

      const actor = pos?.operatorId ?? customerUserId ?? 'order:customer';
      const stockExpiresAt = await this.stock.reserve(tx, order, stockLines, actor);
      if (stockExpiresAt) {
        if (paymentRequired) {
          await tx.order.update({ where: { id: order.id }, data: { stockExpiresAt } });
          order.stockExpiresAt = stockExpiresAt;
        } else {
          await this.stock.commit(tx, order, actor);
        }
      }
      await this.integrationOutbox.enqueueOrderCreated(tx, order);
      await this.localPrinters?.enqueueOrder(tx, order);

      return mapOrderDetail(order);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }).catch(async (error: unknown) => {
      if (this.isUniqueConstraintError(error)) {
        const duplicateOrder = await findDuplicate(this.prisma);
        if (duplicateOrder) return mapOrderDetail(duplicateOrder);
      }
      throw error;
    });
    this.integrationOutbox.kick();
    return result;
  }

  private findIdempotentOrder(
    client: PrismaService | Prisma.TransactionClient,
    storeId: string,
    customerUserId?: string,
    clientRequestId?: string,
  ): Promise<OrderDetailRecord | null> {
    if (!customerUserId || !clientRequestId) return Promise.resolve(null);
    return client.order.findFirst({
      where: { storeId, customerUserId, clientRequestId },
      include: ORDER_DETAIL_INCLUDE,
    }) as Promise<OrderDetailRecord | null>;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
  }

  private async resolveCustomer(
    tx: Prisma.TransactionClient,
    body: CreateOrderDto,
    customerUserId: string | undefined,
    deliveryAddress?: UserAddress,
  ): Promise<{ name: string; mobile: string }> {
    if (deliveryAddress) {
      return { name: deliveryAddress.recipientName, mobile: deliveryAddress.phoneNumber };
    }
    if (!customerUserId) {
      if (!body.customerName || !body.mobile) {
        throw new BadRequestException('An authenticated customer is required.');
      }
      return { name: body.customerName, mobile: body.mobile };
    }

    const phoneIdentity = await tx.authIdentity.findFirst({
      where: { userId: customerUserId, provider: 'PHONE', verifiedAt: { not: null } },
      select: { phoneE164: true },
    });
    if (!phoneIdentity?.phoneE164) {
      throw new BadRequestException('Authenticated customer has no verified phone identity.');
    }

    return { name: body.customerName ?? 'Customer', mobile: phoneIdentity.phoneE164 };
  }

  private async resolveDelivery(
    body: CreateOrderDto,
    customerUserId: string | undefined,
    expectedUpdatedAt?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{ address: UserAddress; snapshot: string } | undefined> {
    if (body.orderType !== 'takeout') return undefined;
    if (!body.addressId) throw new BadRequestException('Delivery address is required.');
    if (!customerUserId) throw new BadRequestException('An authenticated customer is required for delivery.');
    const address = await this.addresses.findOwnedAddress(customerUserId, body.addressId, tx).catch((error: unknown) => {
      if (expectedUpdatedAt && error instanceof NotFoundException) throw checkoutAddressChanged();
      throw error;
    });
    if (expectedUpdatedAt && new Date(address.updatedAt).getTime() !== new Date(expectedUpdatedAt).getTime()) {
      throw checkoutAddressChanged();
    }
    return { address, snapshot: formatDeliveryAddress(address) };
  }

  getOrderSummary(query: QueryOrdersDto, scope: OrderScope = {}) {
    return this.queries.getOrderSummary(query, scope);
  }

  getOrders(query: QueryOrdersDto, scope: OrderScope = {}) {
    return this.queries.getOrders(query, scope);
  }

  getOrderDetail(orderId: string, scope: OrderScope = {}) {
    return this.queries.getOrderDetail(orderId, scope);
  }

  async updateOrderStatus(orderId: string, body: UpdateOrderStatusDto, scope: OrderScope = {}) {
    const targetStatus = body.status;
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        ...this.queries.scopeWhere(scope),
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if ((body.expectedStatus !== undefined && body.expectedStatus !== order.status)
      || (body.expectedPaymentChannel !== undefined && body.expectedPaymentChannel !== order.paymentChannel)) {
      throw new ConflictException('Order changed concurrently. Reload and try again.');
    }

    if (order.isDeleted || order.status === 'DELETED') {
      throw new BadRequestException('Deleted orders cannot be updated');
    }

    if (order.status === targetStatus) {
      return this.getOrderDetail(orderId, scope);
    }

    assertManualOrderTransition(order.status, targetStatus, order.paymentRequired === false ? undefined : order.paymentChannel);
    const terminate = isPendingPaymentTermination(order.status, targetStatus);
    const collectCash = order.status === 'PENDING_PAYMENT' && targetStatus === 'PAID';
    let notifyPickup = false;

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      if (collectCash && order.stockExpiresAt && order.stockExpiresAt <= now) {
        throw new ConflictException('原料预占已过期，无法收款，请重新点餐。');
      }
      const updated = await tx.order.updateMany({
        where: {
          id: orderId,
          status: order.status,
          paymentChannel: order.paymentChannel,
          isDeleted: false,
          ...(collectCash && { OR: [{ stockExpiresAt: null }, { stockExpiresAt: { gt: now } }] }),
          ...this.queries.scopeWhere(scope),
        },
        data: {
          status: targetStatus,
          ...orderStatusTimestampPatch(targetStatus, now),
        },
      });
      if (updated.count !== 1) {
        if (body.expectedStatus !== undefined || body.expectedPaymentChannel !== undefined) {
          throw new ConflictException('Order changed concurrently. Reload and try again.');
        }
        const current = await tx.order.findFirst({
          where: { id: orderId, isDeleted: false, ...this.queries.scopeWhere(scope) },
          select: { status: true },
        });
        if (current?.status === targetStatus) return;
        throw new ConflictException('Order changed concurrently. Reload and try again.');
      }
      if (terminate || collectCash) {
        const activePayment = await tx.paymentIntent.findFirst({
          where: {
            orderId,
            status: { in: BLOCKING_ORDER_PAYMENT_STATUSES },
          },
          select: { paymentNo: true },
        });
        if (activePayment) {
          throw new ConflictException(
            `Order has an active payment attempt (${activePayment.paymentNo})`,
          );
        }
      }
      if (collectCash) await this.stock.commit(tx, order, body.operatorName ?? 'merchant');
      if (terminate) await this.stock.release(tx, order, body.operatorName ?? 'merchant');
      await tx.orderStatusLog.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: targetStatus,
          operatorName: body.operatorName,
          note: body.note,
        },
      });
      if (targetStatus === 'READY' && this.pickupNotifications) {
        notifyPickup = await this.pickupNotifications.enqueueReady(tx, orderId);
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

    if (notifyPickup) this.pickupNotifications?.kick();
    return this.getOrderDetail(orderId, scope);
  }

  async deleteOrder(orderId: string, operatorName?: string, scope: OrderScope = {}) {
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        ...this.queries.scopeWhere(scope),
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.isDeleted || order.status === 'DELETED') {
      return this.getOrderDetail(orderId, scope);
    }

    if (!isDeletableOrderStatus(order.status)) {
      throw new BadRequestException(
        'Only completed, refunded, cancelled, timed-out, or failed orders can be deleted',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.updateMany({
        where: {
          id: orderId,
          status: order.status,
          isDeleted: false,
          ...this.queries.scopeWhere(scope),
        },
        data: {
          status: 'DELETED',
          isDeleted: true,
          deletedAt: new Date(),
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException('Order changed concurrently. Reload and try again.');
      }
      await tx.orderStatusLog.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: 'DELETED',
          operatorName,
          note: 'Soft deleted',
        },
      });
    });

    return this.getOrderDetail(orderId, scope);
  }

}
