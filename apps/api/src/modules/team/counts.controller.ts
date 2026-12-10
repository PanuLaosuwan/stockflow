import { pointInventory } from "./point-inventory.js";
import { calculateCountUsage } from './count-usage.js';
import { countRoundOrder } from './count-round-order.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { BadRequestException, Body, ConflictException, Controller, Delete, NotFoundException, Get, Param, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { TeamService } from './team.service.js';
import { MovementsController } from './movements.controller.js';
import { parse } from './security.js';
const nonnegative = z.number().int().min(0).max(2147483647);
const selection = z.object({ pointId: z.string().uuid(), businessDate: z.iso.date(), round: z.string().regex(/^(OPEN|CLOSE|H(0[0-9]|1[0-9]|2[0-3])(?:D[01])?)$/) }).strict();
const payload = selection.extend({ countedAt: z.iso.datetime({ offset: true }).optional(), productId: z.string().uuid(), version: nonnegative,
  unitsPerPrimary: z.number().int().positive(), dryPrimary: nonnegative, wetPrimary: nonnegative.default(0), wetSecondary: nonnegative.default(0),
  wetMl: z.number().min(0).max(99999999999).multipleOf(0.001).default(0),
}).strict();
function matchingRound(round: string) {
  return /^H\d{2}$/.test(round) ? { in: [round, round + 'D0', round + 'D1'] } : round;
}
@Controller('events/:eventId/counts')
export class CountsController {
  constructor(private readonly s: TeamService) {}
  @Get() async list(@Req() r: Request, @Param('eventId') eventId: string, @Query() query: unknown) {
    const actor = await this.s.actor(r);
    const q = parse(selection.partial().extend({ usage: z.enum(['true', 'total']).optional() }), query);
    return this.s.db.$transaction(async tx => {
      const permission = new MovementsController(this.s);
      const allowed = await permission.scope(tx, eventId, actor.id, true);
      const points = await tx.point.findMany({ where: { eventId, kind: { in: ['STOCK','BAR'] }, ...(allowed ? { id: { in: allowed } } : {}) }, orderBy: { name: 'asc' } });
      if (q.pointId) permission.access(points.map(p => p.id), q.pointId);
      const links = await tx.eventProduct.findMany({ where: { eventId }, include: { product: true }, orderBy: [{ position: 'asc' }, { productId: 'asc' }] });
      const counts = await tx.inventoryCount.findMany({ where: { eventId, ...(q.usage ? { point: { kind: 'BAR' } } : {}), pointId: q.pointId ?? { in: points.map(p => p.id) },
        ...(q.businessDate && q.usage !== 'total' ? { businessDate: new Date(q.businessDate + 'T00:00:00Z') } : {}), ...(q.usage ? { round: 'CLOSE' } : q.round ? { round: matchingRound(q.round) } : {}) },
        include: { product: true, actor: { select: { nickname: true } }, point: true }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] });
      // Old D0/D1 entries can identify the same clock hour. Keep the latest correction per SKU.
      const seen = new Set<string>();
      const visible = counts.filter(c => {
        const key = [c.pointId,c.productId,c.businessDate.toISOString(),c.round.slice(0,3)].join(':');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      visible.sort((left, right) => right.businessDate.getTime() - left.businessDate.getTime()
        || countRoundOrder(left.round) - countRoundOrder(right.round));
      let usage: ReturnType<typeof calculateCountUsage> = [];
      if (q.usage) {
        if (q.usage !== 'total' && !q.businessDate) throw new BadRequestException('กรุณาเลือกวันงาน');
        const ids = points.filter(point => point.kind === 'BAR').map(point => point.id);
        const movements = await tx.movement.findMany({ where: {
          eventId,
          ...(q.usage === 'total' ? {} : { businessDate: new Date(q.businessDate + 'T00:00:00Z') }),
          OR: [{ sourceId: { in: ids } }, { destinationId: { in: ids } }],
          status: 'CONFIRMED',
        }, include: { lines: true } });
        const flows: { businessDate: Date; pointId: string; productId: string; quantity: number; at: Date }[] = [];
        for (const movement of movements) {
          for (const line of movement.lines) {
            const effects = [{ pointId: movement.sourceId, quantity: -line.quantity }];
            if (movement.kind === 'TRANSFER' && movement.destinationId) effects.push({ pointId: movement.destinationId, quantity: line.quantity });
            for (const effect of effects) {
              if (!ids.includes(effect.pointId)) continue;
              flows.push({ ...effect, businessDate: movement.businessDate, productId: line.productId, at: movement.occurredAt });
            }
          }
        }
        usage = calculateCountUsage(visible, flows, new Map(counts.map(row => [row.productId, row.product.volumeMl])));
      }
      const inventory = await pointInventory(tx, eventId, points.map(p => p.id));
      return { receivedProductIds: inventory.receivedProductIds, points, catalogIds: links.map(link => link.productId), products: [...new Map([...links.map(l => l.product), ...counts.map(c => c.product)].map(p => [p.id,p])).values()],
        counts: visible.map((c, index) => ({ ...c, ...usage[index], businessDate: c.businessDate.toISOString().slice(0,10), wetMl: Number(c.wetMl) })) };
    }, { isolationLevel: 'RepeatableRead' });
  }
  @Get('latest') async latest(@Req() request: Request, @Param('eventId') eventId: string, @Query() query: unknown) {
    const actor = await this.s.actor(request);
    const target = parse(selection, query);
    const day = new Date(target.businessDate + 'T00:00:00Z');
    const targetOrder = countRoundOrder(target.round);
    return this.s.db.$transaction(async tx => {
      const permission = new MovementsController(this.s);
      permission.access(await permission.scope(tx, eventId, actor.id, true), target.pointId);
      const candidates = await tx.inventoryCount.findMany({
        where: { eventId, pointId: target.pointId, businessDate: { lte: day } },
        select: { productId: true, businessDate: true, round: true, dryUnits: true, wetUnits: true, wetMl: true, updatedAt: true },
        orderBy: [{ businessDate: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }],
      });
      const latest = new Map<string, typeof candidates[number]>();
      for (const candidate of candidates) {
        const order = countRoundOrder(candidate.round);
        if (+candidate.businessDate === +day && order >= targetOrder) continue;
        const previous = latest.get(candidate.productId);
        if (!previous || (+previous.businessDate === +candidate.businessDate && order > countRoundOrder(previous.round))) {
          latest.set(candidate.productId, candidate);
        }
      }
      return Array.from(latest.values(), row => ({ ...row, businessDate: row.businessDate.toISOString().slice(0,10), wetMl: Number(row.wetMl) }));
    }, { isolationLevel: 'RepeatableRead' });
  }
  @Delete('round') async removeRound(@Req() r: Request, @Param('eventId') eventId: string, @Body() body: unknown) {
    this.s.mutation(r);
    const actor = await this.s.actor(r);
    const d = parse(selection.extend({ counts: z.array(z.object({
      id: z.string().uuid(), version: z.number().int().positive(),
    }).strict()).min(1).max(500) }).strict(), body);
    if (new Set(d.counts.map(row => row.id)).size !== d.counts.length) throw new BadRequestException('ยอดนับต้องไม่ซ้ำกัน');
    return this.s.db.$transaction(async tx => {
      await this.s.lock(tx);
      const permission = new MovementsController(this.s);
      permission.access(await permission.scope(tx, eventId, actor.id, true), d.pointId);
      const where = { eventId, pointId: d.pointId, businessDate: new Date(d.businessDate + 'T00:00:00Z'),
        round: matchingRound(d.round.startsWith('H') ? d.round.slice(0,3) : d.round) };
      const rows = await tx.inventoryCount.findMany({ where, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] });
      // Match the visible latest correction per SKU, and remove legacy hour aliases together.
      const latest = new Map<string, typeof rows[number]>();
      for (const row of rows) if (!latest.has(row.productId)) latest.set(row.productId, row);
      const expected = new Map(d.counts.map(row => [row.id, row.version]));
      if (latest.size !== expected.size || [...latest.values()].some(row => expected.get(row.id) !== row.version)) {
        throw new ConflictException('ยอดรอบนี้เปลี่ยนแล้ว กรุณาปิดหน้าต่างและโหลดใหม่ก่อนยกเลิก');
      }
      const removed = await tx.inventoryCount.deleteMany({ where });
      return { removed: removed.count };
    });
  }
  @Delete(':id') async remove(@Req() r: Request, @Param('eventId') eventId: string, @Param('id') id: string, @Body() body: unknown) {
    this.s.mutation(r);
    const actor = await this.s.actor(r);
    const d = parse(z.object({ version: z.number().int().positive() }).strict(), body);
    return this.s.db.$transaction(async tx => {
      await this.s.lock(tx);
      const permission = new MovementsController(this.s);
      const allowed = await permission.scope(tx, eventId, actor.id);
      const count = await tx.inventoryCount.findFirst({ where: { id, eventId } });
      if (!count) throw new NotFoundException('ไม่พบยอดนับนี้');
      permission.access(allowed, count.pointId);
      if (count.version !== d.version) throw new ConflictException('ยอดนี้ถูกแก้ไขแล้ว กรุณาโหลดใหม่ก่อนลบ');
      await tx.inventoryCount.delete({ where: { id } });
      return { ok: true };
    });
  }
  @Put() async save(@Req() r: Request, @Param('eventId') eventId: string, @Body() body: unknown) {
    this.s.mutation(r); const actor = await this.s.actor(r); const d = parse(payload, body);
    return this.s.db.$transaction(async tx => {
      await this.s.lock(tx);
      return this.saveRow(tx, eventId, actor.id, d);
    });
  }
  @Put('batch') async saveBatch(@Req() r: Request, @Param('eventId') eventId: string, @Body() body: unknown) {
    this.s.mutation(r); const actor = await this.s.actor(r);
    const d = parse(selection.extend({ countedAt: z.iso.datetime({ offset: true }).optional(), lines: z.array(payload.omit({ pointId: true, businessDate: true, round: true, countedAt: true })).min(1).max(500) }).strict(), body);
    if (new Set(d.lines.map(l => l.productId)).size !== d.lines.length) throw new BadRequestException('สินค้าในรอบต้องไม่ซ้ำกัน');
    return this.s.db.$transaction(async tx => {
      await this.s.lock(tx);
      const saved = [];
      for (const line of d.lines) saved.push(await this.saveRow(tx,eventId,actor.id,{...line,pointId:d.pointId,businessDate:d.businessDate,round:d.round,countedAt:d.countedAt}));
      return { saved: saved.length };
    }, { timeout: 30000 });
  }
  private async saveRow(tx: Prisma.TransactionClient, eventId: string, actorId: string, d: z.infer<typeof payload>) {
    const businessDate = new Date(d.businessDate + 'T00:00:00Z');
    if (d.round.startsWith('H') && !d.countedAt) throw new BadRequestException('กรุณาระบุเวลาสำหรับรอบชั่วโมง');
    const countedAt = d.countedAt ? new Date(d.countedAt) : new Date();
    const local = new Date(countedAt.getTime() + 7 * 3600000);
    const dayDifference = (Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()) - businessDate.getTime()) / 86400000;
    if (d.round.startsWith('H') && ![0,1].includes(dayDifference)) throw new BadRequestException('วันที่นับต้องเป็นวันงานหรือวันถัดไป');
    if (d.round.startsWith('H') && (local.getUTCHours() !== Number(d.round.slice(1,3)) || local.getUTCMinutes() !== 0 || local.getUTCSeconds() !== 0 || local.getUTCMilliseconds() !== 0 || dayDifference !== Number(d.round.slice(4))))
      throw new BadRequestException('เวลานับต้องตรงกับรอบชั่วโมงที่เลือก');
      const permission = new MovementsController(this.s);
      permission.access(await permission.scope(tx,eventId,actorId,true),d.pointId);
      if (!await tx.point.findFirst({ where: { id: d.pointId, eventId, kind: { in: ['BAR','STOCK'] } } })) throw new BadRequestException('เลือกจุดใน Event นี้');
      const key = { eventId, pointId: d.pointId, productId: d.productId, businessDate, round: d.round };
      const old = await tx.inventoryCount.findFirst({
        where: { ...key, round: matchingRound(d.round) },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      });
      if ((old?.version ?? 0) !== d.version) throw new ConflictException('ยอดนี้ถูกแก้ไขแล้ว กรุณาโหลดใหม่ก่อนบันทึก');
      if (!old && !await tx.eventProduct.findUnique({ where: { eventId_productId: { eventId, productId: d.productId } } })) throw new BadRequestException('เลือกสินค้าใน Event นี้');
      const product = await tx.product.findUniqueOrThrow({ where: { id: d.productId } });
      if (product.unitsPerPrimary !== d.unitsPerPrimary) throw new ConflictException('หน่วยสินค้าถูกแก้ไข กรุณาโหลดใหม่');
      if (d.wetMl && (product.category !== 'เหล้า' || !product.volumeMl)) throw new BadRequestException('ยอด ml ใช้กับเหล้าที่ระบุปริมาตรต่อขวดแล้วเท่านั้น');
      if (!product.secondaryUnit && d.wetSecondary !== 0) throw new BadRequestException("สินค้านี้ไม่มีหน่วยรอง กรุณากรอกเฉพาะหน่วยหลัก");
      const dryUnits = d.dryPrimary * product.unitsPerPrimary;
      const wetUnits = d.wetPrimary * product.unitsPerPrimary + d.wetSecondary;
      if (![dryUnits,wetUnits].every(n => Number.isSafeInteger(n) && n <= 2147483647)) throw new BadRequestException('จำนวนเกินขอบเขตที่รองรับ');
      const data = { countedAt, dryUnits, wetUnits, wetMl: d.wetMl, actorId: actorId };
      return old ? tx.inventoryCount.update({ where: { id: old.id }, data: { ...data, version: { increment: 1 } } }) : tx.inventoryCount.create({ data: { ...key, ...data } });
  }
}
