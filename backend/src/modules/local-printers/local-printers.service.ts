import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@lingdian/db';
import { PrismaService } from '../../prisma/prisma.service';
import { mapOrderDetail, ORDER_DETAIL_INCLUDE, type OrderDetailRecord } from '../orders/order-presenter';
import { readStoredReceipt } from './receipt-format';
import { orderReceipt, testReceipt } from './receipt';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const jobSummary = { id: true, kind: true, status: true, orderNo: true, updatedAt: true } as const;

function deviceHash(authorization?: string) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(authorization ?? '')?.[1];
  if (!token) throw new UnauthorizedException('Invalid printer credential');
  return digest(token);
}

@Injectable()
export class LocalPrintersService {
  constructor(private readonly prisma: PrismaService) {}

  async status(storeId: string) {
    const store = await this.prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: {
      receiptFooter: true,
      localPrinter: { select: {
        printerName: true, autoPrint: true, lastSeenAt: true,
        jobs: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: jobSummary },
      } },
    } });
    const row = store.localPrinter;
    return { footer: store.receiptFooter ?? '', printerName: row?.printerName ?? null, autoPrint: row?.autoPrint ?? false,
      online: !!row?.lastSeenAt && Date.now() - row.lastSeenAt.getTime() < 45_000,
      latest: row?.jobs[0] ?? null };
  }

  async setFooter(storeId: string, text: string) {
    const footer = text.replace(/\r\n?/g, '\n').trim();
    await this.prisma.store.update({ where: { id: storeId }, data: { receiptFooter: footer || null }, select: { id: true } });
    return { footer };
  }

  async pair(storeId: string) {
    const ticket = randomBytes(32).toString('hex');
    const fields = { pairingHash: digest(ticket), pairingExpires: new Date(Date.now() + 10 * 60_000) };
    await this.prisma.localPrinter.upsert({ where: { storeId }, create: { storeId, ...fields }, update: fields });
    return { ticket };
  }

  async enroll(storeId: string, ticket: string, printerName: string, authorization?: string) {
    const key = deviceHash(authorization);
    const result = await this.prisma.localPrinter.updateMany({
      where: { storeId, pairingHash: digest(ticket), pairingExpires: { gt: new Date() } },
      data: { deviceHash: key, printerName, lastSeenAt: new Date(), pairingHash: null, pairingExpires: null },
    });
    if (!result.count && !await this.prisma.localPrinter.count({ where: { storeId, deviceHash: key } })) {
      throw new UnauthorizedException('Pairing expired or replaced');
    }
    return { connected: true };
  }

  async disconnect(storeId: string) {
    await this.prisma.localPrinter.deleteMany({ where: { storeId } });
    return { disconnected: true };
  }

  async setAuto(storeId: string, enabled: boolean) {
    const changed = await this.prisma.localPrinter.updateMany({ where: { storeId, deviceHash: { not: null } }, data: { autoPrint: enabled } });
    if (!changed.count) throw new ConflictException('请先绑定收银电脑');
    return this.status(storeId);
  }

  async enqueueOrder(tx: Prisma.TransactionClient, order: OrderDetailRecord) {
    // Keep unpairing from deleting the parent between checking the switch and queueing the order.
    const allowed = await tx.$queryRaw<{ receiptFooter: string | null }[]>`
      SELECT s.receiptFooter FROM local_printers p JOIN stores s ON s.id = p.storeId WHERE p.storeId = ${order.storeId}
        AND p.autoPrint = TRUE AND p.deviceHash IS NOT NULL LOCK IN SHARE MODE`;
    if (!allowed.length) return;
    await tx.localPrintJob.createMany({ skipDuplicates: true, data: [{
      storeId: order.storeId, kind: 'ORDER', orderId: order.id, orderNo: order.orderNo,
      requestKey: 'order:' + order.id, receipt: JSON.stringify(orderReceipt(mapOrderDetail(order), false, allowed[0].receiptFooter)),
    }] });
  }

  async manual(storeId: string, requestId: string, orderId?: string) {
    return this.prisma.$transaction(async tx => {
      const printer = await tx.localPrinter.findFirst({ where: { storeId, deviceHash: { not: null } }, select: { store: { select: { name: true, receiptFooter: true } } } });
      if (!printer) throw new ConflictException('请先在系统设置绑定本机打印机');
      const order = orderId ? await tx.order.findFirst({ where: { storeId, id: orderId, isDeleted: false }, include: ORDER_DETAIL_INCLUDE }) : null;
      if (orderId && !order) throw new NotFoundException('Order not found');
      const requestKey = (order ? 'copy:' + order.id + ':' : 'test:') + requestId;
      await tx.localPrintJob.createMany({ skipDuplicates: true, data: [{
        storeId, requestKey, kind: order ? 'COPY' : 'TEST', orderId: order?.id, orderNo: order?.orderNo,
        receipt: JSON.stringify(order ? orderReceipt(mapOrderDetail(order), true, printer.store.receiptFooter) : testReceipt(printer.store.name, new Date(), printer.store.receiptFooter)),
      }] });
      return tx.localPrintJob.findUniqueOrThrow({ where: { storeId_requestKey: { storeId, requestKey } }, select: jobSummary });
    });
  }

  // Heartbeat locks the binding until the device operation commits, including during a rebind.
  private withDevice<T>(storeId: string, authorization: string | undefined, work: (tx: Prisma.TransactionClient, key: string) => Promise<T>) {
    const key = deviceHash(authorization);
    return this.prisma.$transaction(async tx => {
      const bound = await tx.localPrinter.updateMany({ where: { storeId, deviceHash: key }, data: { lastSeenAt: new Date() } });
      if (!bound.count) throw new UnauthorizedException('Printer binding has been revoked');
      return work(tx, key);
    });
  }

  next(storeId: string, authorization?: string) {
    return this.withDevice(storeId, authorization, async tx => {
      const job = await tx.localPrintJob.findFirst({ where: { storeId, status: 'PENDING' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, receipt: true } });
      return { id: job?.id ?? '', ...readStoredReceipt(job?.receipt ?? '') };
    });
  }

  start(storeId: string, id: string, authorization?: string) {
    return this.withDevice(storeId, authorization, async (tx, key) => {
      const claim = await tx.localPrintJob.updateMany({ where: { id, storeId, status: 'PENDING' }, data: { status: 'DISPATCHING', claimedBy: key } });
      return { acquired: claim.count === 1 };
    });
  }

  finish(storeId: string, id: string, status: 'SUBMITTED' | 'PDF_SAVED' | 'FAILED', authorization?: string) {
    return this.withDevice(storeId, authorization, async (tx, key) => {
      await tx.localPrintJob.updateMany({ where: { id, storeId, status: 'DISPATCHING', claimedBy: key },
        data: { status, receipt: '' } });
      return { acknowledged: true };
    });
  }
}
