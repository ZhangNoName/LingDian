import { OrderStatus, Prisma } from '@lingdian/db';

export const paidStatuses: OrderStatus[] = ['PAID', 'PREPARING', 'READY', 'COMPLETED'];

// All sales aggregates use the same eligibility rule for the orders table aliased as o.
export const paidOrderCondition = Prisma.sql`o.paymentRequired = true AND o.status IN (${Prisma.join(paidStatuses)})`;
