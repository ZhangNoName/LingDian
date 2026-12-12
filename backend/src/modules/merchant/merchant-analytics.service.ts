import { BadRequestException, Injectable } from '@nestjs/common';
import type { AnalyticsDay, AnalyticsTotals, MerchantAnalytics } from '@lingdian/contracts';
import { Prisma } from '@lingdian/db';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { PrismaService } from '../../prisma/prisma.service';
import { AnalyticsQueryDto, analyticsPeriod } from './dto/analytics-query.dto';
import { paidOrderCondition } from './merchant-sales';
import { MerchantStoreScope } from './merchant-store-scope';

type Numeric = number | bigint | Prisma.Decimal;
type Aggregate = Record<keyof AnalyticsTotals | 'bucket', Numeric>;
type Product = { productName: string; skuName: string | null; quantity: Numeric; amountCents: Numeric };
type Supplier = { supplierId: string; supplierName: string; receiptCount: Numeric; costCents: Numeric };
type Material = { itemId: string; itemName: string; unit: string; quantity: Numeric; receiptCount: Numeric; costCents: Numeric };

const zero: AnalyticsTotals = {
  salesCents: 0, paidOrders: 0, totalOrders: 0, refundedOrders: 0,
  purchaseCents: 0, receiptCount: 0, manualReceipts: 0,
};
const fields = Object.keys(zero) as (keyof AnalyticsTotals)[];

function integer(value: Numeric): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new BadRequestException('analytics.tooLarge');
  return n;
}

// A balanced CASE finds the day in at most nine comparisons, without relying on server
// time-zone tables. Bucket 0 is the entire previous period, 1..N are current local days.
function dayBucket(days: { start: Date }[], low = 0, high = days.length): Prisma.Sql {
  if (low === high) return Prisma.sql`(0 + ${low})`;
  const mid = Math.floor((low + high) / 2);
  return Prisma.sql`CASE WHEN createdAt < ${days[mid].start}
    THEN ${dayBucket(days, low, mid)} ELSE ${dayBucket(days, mid + 1, high)} END`;
}

async function dailyTotals(tx: Prisma.TransactionClient, storeId: string, period: ReturnType<typeof analyticsPeriod>) {
  const bucket = dayBucket(period.days);
  const range = Prisma.sql`storeId = ${storeId} AND createdAt >= ${period.previousStart} AND createdAt < ${period.end}`;
  const rows = await tx.$queryRaw<Aggregate[]>(Prisma.sql`
    SELECT ${bucket} AS bucket,
      SUM(CASE WHEN ${paidOrderCondition} THEN ROUND(o.payableAmount * 100) ELSE 0 END) AS salesCents,
      SUM(CASE WHEN ${paidOrderCondition} THEN 1 ELSE 0 END) AS paidOrders,
      COUNT(*) AS totalOrders,
      SUM(CASE WHEN o.status = 'REFUNDED' THEN 1 ELSE 0 END) AS refundedOrders,
      0 AS purchaseCents, 0 AS receiptCount, 0 AS manualReceipts
    FROM orders o WHERE ${range} AND o.isDeleted = false
    GROUP BY bucket
    UNION ALL
    SELECT ${bucket} AS bucket, 0, 0, 0, 0, SUM(totalCostCents), COUNT(*), 0
    FROM purchase_receipts WHERE ${range}
    GROUP BY bucket
    UNION ALL
    SELECT ${bucket} AS bucket, 0, 0, 0, 0, 0, 0, COUNT(*)
    FROM inventory_movements WHERE ${range} AND kind = 'RECEIVE' AND purchaseReceiptId IS NULL
    GROUP BY bucket
  `);
  const days: AnalyticsDay[] = period.days.map(({ date }) => ({ date, ...zero }));
  const previous = { ...zero };
  const totals = { ...zero };
  for (const row of rows) {
    const index = integer(row.bucket);
    const target = index === 0 ? previous : days[index - 1];
    for (const key of fields) {
      const value = integer(row[key]);
      target[key] = integer(target[key] + value);
      // A sum across otherwise safe days must also be representable by the client.
      if (index !== 0) totals[key] = integer(totals[key] + value);
    }
  }
  return { days, previous };
}

@Injectable()
export class MerchantAnalyticsService {
  constructor(private readonly prisma: PrismaService, private readonly scope: MerchantStoreScope) {}

  async snapshot(
    user: AuthenticatedUser,
    requestedStoreId: string | undefined,
    query: AnalyticsQueryDto,
  ): Promise<MerchantAnalytics> {
    const [storeId] = this.scope.forRequest(user, requestedStoreId);
    const period = analyticsPeriod(query);
    const { start, end } = period;
    return this.prisma.$transaction(async tx => {
      const { days, previous } = await dailyTotals(tx, storeId, period);
      const products = await tx.$queryRaw<Product[]>(Prisma.sql`
        SELECT i.productName, i.skuName, SUM(i.quantity) AS quantity, SUM(ROUND(i.subtotal * 100)) AS amountCents
        FROM orders o JOIN order_items i ON i.orderId = o.id
        WHERE o.storeId = ${storeId} AND o.createdAt >= ${start} AND o.createdAt < ${end}
          AND o.isDeleted = false AND ${paidOrderCondition}
        GROUP BY i.productId, i.skuId, i.productName, i.skuName
        ORDER BY amountCents DESC, quantity DESC, i.productId, i.skuId, i.productName, i.skuName LIMIT 10
      `);

      // Use historical snapshots and booked receipt costs, even if the unreceived balance was cancelled.
      const receipts = Prisma.sql`r.storeId = ${storeId} AND r.createdAt >= ${start} AND r.createdAt < ${end}`;
      const suppliers = await tx.$queryRaw<Supplier[]>(Prisma.sql`
        SELECT p.supplierId, p.supplierName, COUNT(*) AS receiptCount, SUM(r.totalCostCents) AS costCents
        FROM purchase_receipts r JOIN purchase_orders p ON p.id = r.orderId AND p.storeId = r.storeId
        WHERE ${receipts}
        GROUP BY p.supplierId, p.supplierName, p.supplierCode
        ORDER BY costCents DESC, p.supplierId, p.supplierName, p.supplierCode LIMIT 10
      `);
      const materials = await tx.$queryRaw<Material[]>(Prisma.sql`
        SELECT l.itemId, l.itemName, l.unit, SUM(i.quantity) AS quantity,
          COUNT(DISTINCT r.id) AS receiptCount, SUM(i.costCents) AS costCents
        FROM purchase_receipts r
        JOIN purchase_receipt_lines i ON i.receiptId = r.id AND i.storeId = r.storeId
        JOIN purchase_order_lines l ON l.id = i.orderLineId AND l.storeId = r.storeId AND l.orderId = r.orderId
        WHERE ${receipts}
        GROUP BY l.itemId, l.itemName, l.itemCode, l.unit
        ORDER BY costCents DESC, l.itemId, l.itemName, l.itemCode, l.unit LIMIT 10
      `);
      return {
        storeId, startAt: start.toISOString(), endAt: end.toISOString(), days, previous,
        products: products.map(row => ({
          ...row, quantity: integer(row.quantity), amountCents: integer(row.amountCents),
        })),
        suppliers: suppliers.map(row => ({
          ...row, receiptCount: integer(row.receiptCount), costCents: integer(row.costCents),
        })),
        materials: materials.map(row => ({
          ...row, receiptCount: integer(row.receiptCount), quantity: integer(row.quantity) / 1000,
          costCents: integer(row.costCents),
        })),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30000 });
  }
}
