import type { PosOrderInput } from '@lingdian/contracts';
import type { Prisma } from '@lingdian/db';
import { ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ORDER_DETAIL_INCLUDE, type OrderDetailRecord } from './order-presenter';

const digest = (values: unknown[]) => createHash('sha256').update(JSON.stringify(values)).digest('hex');

export type PosAttempt = {
  orderNo: string;
  operatorId: string;
  fingerprint: string;
  findPrevious(tx: Prisma.TransactionClient): Promise<OrderDetailRecord | null>;
};

/**
 * Walk-ins have no customerUserId, so the customer composite unique index cannot
 * serialize their retries. Use the unique orderNo for the store/request pair and
 * keep the normalized payload digest in the order's 64-character clientRequestId.
 */
export function posAttempt(storeId: string, input: PosOrderInput, operatorId: string): PosAttempt {
  const orderNo = `LDPS${digest([storeId, input.clientRequestId]).slice(0, 24).toUpperCase()}`;
  const fingerprint = digest([
    input.orderType, input.expectedPayableCents, input.remark,
    input.items.map(item => [
      item.skuId, item.quantity, item.expectedUnitCents, item.remark,
      (item.selections ?? []).map(s => [s.selectionGroupId, s.selectionOptionId, s.quantity ?? 1]),
    ]),
  ]);

  return {
    orderNo,
    operatorId,
    fingerprint,
    async findPrevious(tx: Prisma.TransactionClient) {
      const existing = await tx.order.findFirst({
        where: { storeId, orderSource: 'POS', orderNo },
        include: ORDER_DETAIL_INCLUDE,
      });
      if (existing && existing.clientRequestId !== fingerprint) {
        throw new ConflictException({
          message: '此请求已用于其他订单，请核对订单后重新提交。',
          data: { reason: 'POS_REQUEST_CONFLICT' },
        });
      }
      return existing;
    },
  };
}
