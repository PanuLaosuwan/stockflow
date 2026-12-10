import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { countRoundOrder } from './count-round-order.js';

/** Physical observations replace the ledger through countedAt; pending outflows reserve stock. */
export async function pointInventory(tx: Prisma.TransactionClient, eventId: string, pointIds: string[], excludeMovementId?: string) {
  const [receipts, movements, counts] = await Promise.all([
    tx.receipt.findMany({ where: { eventId, stockPointId: { in: pointIds } }, include: { lines: true } }),
    tx.movement.findMany({ where: { eventId, ...(excludeMovementId ? { id: { not: excludeMovementId } } : {}),
      OR: [{ sourceId: { in: pointIds } }, { destinationId: { in: pointIds } }] }, include: { lines: true } }),
    tx.inventoryCount.findMany({ where: { eventId, pointId: { in: pointIds } }, include: { product: true },
      orderBy: [{ businessDate: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }] }),
  ]);
  const latest = new Map<string, typeof counts[number]>();
  const key = (point: string, product: string) => point + ':' + product;
  for (const count of counts) {
    const k = key(count.pointId, count.productId), previous = latest.get(k);
    if (!previous || (+count.businessDate === +previous.businessDate && countRoundOrder(count.round) > countRoundOrder(previous.round))) latest.set(k, count);
  }
  const values = new Map<string, Prisma.Decimal>();
  const unknown = new Set<string>();
  const received: Record<string, string[]> = Object.fromEntries(pointIds.map(id => [id, []]));
  const markReceived = (pointId: string, productId: string) => {
    if (received[pointId] && !received[pointId]!.includes(productId)) received[pointId]!.push(productId);
  };
  const add = (pointId: string, productId: string, quantity: number, at?: Date) => {
    if (!received[pointId]) return;
    const k = key(pointId, productId), snapshot = latest.get(k);
    if (at && snapshot) {
      // Hourly rounds belong to the selected business day, ordered 08:00 through 07:00.
      const hour = Number(snapshot.round.slice(1,3));
      const boundary = snapshot.round.startsWith('H')
        ? new Date(+snapshot.businessDate + ((hour < 8 ? 24 : 0) + hour - 7) * 3600000)
        : snapshot.countedAt;
      if (at <= boundary) return;
    }
    values.set(k, (values.get(k) ?? new Prisma.Decimal(0)).plus(quantity));
  };
  for (const [k, count] of latest) {
    if (count.wetMl.gt(0) && !count.product.volumeMl) unknown.add(k);
    values.set(k, new Prisma.Decimal(count.dryUnits).plus(count.wetUnits)
      .plus(count.product.volumeMl ? count.wetMl.div(count.product.volumeMl) : 0));
  }
  for (const receipt of receipts) for (const line of receipt.lines) {
    markReceived(receipt.stockPointId, line.productId);
    add(receipt.stockPointId, line.productId, line.quantity, receipt.receivedAt);
  }
  for (const movement of movements) for (const line of movement.lines) {
    if (movement.status === 'CONFIRMED') {
      const effectiveAt = movement.kind === 'TRANSFER' && movement.confirmedAt && movement.confirmedAt > movement.occurredAt ? movement.confirmedAt : movement.occurredAt;
      add(movement.sourceId, line.productId, -line.quantity, effectiveAt);
      if (movement.kind === 'TRANSFER' && movement.destinationId) {
        markReceived(movement.destinationId, line.productId);
        add(movement.destinationId, line.productId, line.quantity, effectiveAt);
      }
    } else if (movement.kind === 'TRANSFER' && movement.status === 'PENDING') {
      // Reservations remain active even if the latest physical count is newer.
      add(movement.sourceId, line.productId, -line.quantity);
    }
  }
  const available: Record<string, Record<string, number | null>> = {};
  for (const id of pointIds) {
    available[id] = {};
    for (const productId of new Set([...received[id]!, ...counts.filter(c => c.pointId === id).map(c => c.productId)])) {
      const k = key(id, productId);
      available[id]![productId] = unknown.has(k) ? null : (values.get(k) ?? new Prisma.Decimal(0)).toNumber();
    }
  }
  return { receivedProductIds: received, available, values, unknown };
}

export async function assertTransferAvailable(tx: Prisma.TransactionClient, eventId: string, sourceId: string,
  lines: { productId: string; quantity: number }[], excludeMovementId?: string) {
  const inventory = await pointInventory(tx, eventId, [sourceId], excludeMovementId);
  for (const line of lines) {
    const k = sourceId + ':' + line.productId;
    if (inventory.unknown.has(k)) throw new BadRequestException('คำนวณยอดที่โยกได้ไม่ได้ กรุณาตรวจปริมาตรสินค้าที่นับเป็น ml');
    const available = inventory.values.get(k) ?? new Prisma.Decimal(0);
    if (available.lt(line.quantity)) {
      const product = await tx.product.findUniqueOrThrow({ where: { id: line.productId } });
      throw new BadRequestException(`${product.name}: จำนวนโอนเกินยอดที่มีหลังหักรายการรอยืนยัน (เหลือ ${Prisma.Decimal.max(available, 0).toFixed(3)} ${product.secondaryUnit || product.primaryUnit})`);
    }
  }
}
