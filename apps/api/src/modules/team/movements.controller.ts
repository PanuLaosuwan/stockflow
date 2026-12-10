import { pointInventory, assertTransferAvailable } from "./point-inventory.js";
import { countRoundOrder } from './count-round-order.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import { TeamService } from "./team.service.js";
import { parse } from "./security.js";
import type { Prisma } from "../../generated/prisma/client.js";
const MAX = 2147483647;
const lineInput = z
  .object({
    productId: z.string().uuid(),
    primaryQuantity: z.number().int().min(0).max(MAX),
    secondaryQuantity: z.number().int().min(0).max(MAX),
    unitsPerPrimary: z.number().int().positive().max(MAX),
  })
  .strict();
const input = z
  .object({
    kind: z.enum(["TRANSFER", "ISSUE", "DAMAGE", "LOSS"]),
    sourceId: z.string().uuid(),
    destinationId: z.string().uuid().nullable(),
    businessDate: z.iso.date(),
    occurredAt: z.iso.datetime({ offset: true }),
    reason: z.string().trim().max(4000).default(""),
    lines: z.array(lineInput).min(1).max(500),
  })
  .strict();
const versionInput = z
  .object({ version: z.number().int().positive() })
  .strict();
const include = {
  source: { select: { id: true, name: true, kind: true } },
  destination: { select: { id: true, name: true, kind: true } },
  createdBy: { select: { nickname: true } },
  updatedBy: { select: { nickname: true } },
  confirmedBy: { select: { nickname: true } },
  lines: { orderBy: { position: "asc" as const }, include: { product: true } },
};
@Controller("events/:eventId/movements")
export class MovementsController {
  constructor(private readonly s: TeamService) {}
  async scope(tx: Prisma.TransactionClient, eventId: string, userId: string, includeGroupBars = false) {
    const m = await tx.membership.findUnique({
      where: { eventId_userId: { eventId, userId } },
      include: { assignments: { include: { point: true } } },
    });
    if (!m) throw new ForbiddenException("ยังไม่ได้รับมอบหมายใน Event นี้");
    if (m.role === "ASSISTANT" || m.role === "HEAD_MANPOWER") return null;
    const assigned = m.assignments
      .filter(
        (a) =>
          a.point.eventId === eventId &&
          a.point.kind === (m.role === "HEAD_STOCK" ? "STOCK" : "BAR"),
      )
      .map((a) => a.pointId);
    if (m.role === "HEAD_STOCK" && includeGroupBars) {
      const bars = await tx.point.findMany({ where: { eventId, kind: "BAR", primaryStockId: { in: assigned } }, select: { id: true } });
      return [...assigned, ...bars.map(bar => bar.id)];
    }
    return assigned;
  }
  access(allowed: string[] | null, id: string) {
    if (allowed && !allowed.includes(id))
      throw new ForbiddenException("จัดการได้เฉพาะจุดที่ได้รับมอบหมาย");
  }
  async points(
    tx: Prisma.TransactionClient,
    eventId: string,
    d: z.infer<typeof input>,
  ) {
    const ids = [d.sourceId, ...(d.destinationId ? [d.destinationId] : [])];
    if (
      d.kind === "TRANSFER"
        ? !d.destinationId || d.sourceId === d.destinationId
        : d.destinationId !== null
    )
      throw new BadRequestException(
        "การโอนต้องมีต้นทางและปลายทางต่างกัน ส่วนเบิก/เสียหาย/สูญหายไม่มีปลายทาง",
      );
    if (
      (await tx.point.count({
        where: { eventId, id: { in: ids }, kind: { in: ["BAR", "STOCK"] } },
      })) !== ids.length
    )
      throw new BadRequestException(
        "เลือกจุด Bar หรือ Stock ใน Event นี้เท่านั้น",
      );
  }
  async transferScope(tx: Prisma.TransactionClient, eventId: string, userId: string, d: z.infer<typeof input>) {
    if (d.kind !== "TRANSFER") return;
    const member = await tx.membership.findUnique({ where: { eventId_userId: { eventId, userId } } });
    if (member?.role !== "HEAD_BAR") return;
    const points = await tx.point.findMany({ where: { eventId, id: { in: [d.sourceId, d.destinationId!] } } });
    const source = points.find(p => p.id === d.sourceId);
    const destination = points.find(p => p.id === d.destinationId);
    if (source?.kind !== "BAR" || destination?.kind !== "BAR" || !source.primaryStockId || source.primaryStockId !== destination.primaryStockId)
      throw new ForbiddenException("Head Bar โอนได้เฉพาะบาร์ภายใต้ Stock เดียวกับบาร์ต้นทาง");
  }
  async lines(
    tx: Prisma.TransactionClient,
    eventId: string,
    lines: z.infer<typeof lineInput>[],
    existing: string[],
  ) {
    const ids = lines.map((l) => l.productId);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException("สินค้าในรายการต้องไม่ซ้ำกัน");
    const links = await tx.eventProduct.findMany({
      where: { eventId, productId: { in: ids } },
    });
    if (
      ids.some(
        (id) =>
          !existing.includes(id) && !links.some((p) => p.productId === id),
      )
    )
      throw new BadRequestException("เลือกสินค้าใน Event นี้เท่านั้น");
    const products = await tx.product.findMany({ where: { id: { in: ids } } });
    return lines.map((l, position) => {
      const p = products.find((x) => x.id === l.productId);
      if (!p) throw new BadRequestException("สินค้าถูกลบแล้ว");
      if (p.unitsPerPrimary !== l.unitsPerPrimary)
        throw new ConflictException("หน่วยสินค้าถูกแก้ไข กรุณาโหลดใหม่");
      if (!p.secondaryUnit && l.secondaryQuantity !== 0) throw new BadRequestException("สินค้านี้ไม่มีหน่วยรอง กรุณากรอกเฉพาะหน่วยหลัก");
      const quantity =
        l.primaryQuantity * p.unitsPerPrimary + l.secondaryQuantity;
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX)
        throw new BadRequestException(
          "จำนวนต้องเป็นจำนวนเต็มมากกว่า 0 และไม่เกิน 2,147,483,647 หน่วยย่อย",
        );
      return { productId: l.productId, quantity, position };
    });
  }
  @Get() async list(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Query() query: unknown,
  ) {
    const u = await this.s.actor(r);
    const q = parse(z.object({ day: z.iso.date().optional() }).strict(), query);
    return this.s.db.$transaction(
      async (tx) => {
        const allowed = await this.scope(tx, eventId, u.id, true);
        const points = await tx.point.findMany({
          where: { eventId, kind: { in: ["BAR", "STOCK"] } },
          orderBy: { name: "asc" },
        });
        const links = await tx.eventProduct.findMany({
          where: { eventId },
          include: { product: true },
          orderBy: [{ position: "asc" }, { productId: "asc" }],
        });
        const history = await tx.movement.findMany({
          where: {
            eventId,
            ...(q.day ? { businessDate: new Date(q.day + "T00:00:00Z") } : {}),
            ...(allowed
              ? {
                  OR: [
                    { sourceId: { in: allowed } },
                    { destinationId: { in: allowed } },
                  ],
                }
              : {}),
          },
          include,
          orderBy: [{ occurredAt: "desc" }, { code: "desc" }],
        });
        const visiblePoints = allowed && new Set(allowed);
        const stockIds = points.filter(p => p.kind === "STOCK" && (!allowed || allowed.includes(p.id))).map(p => p.id);
        const receipts = await tx.receipt.findMany({
          where: { eventId, stockPointId: { in: stockIds },
            ...(q.day ? { receivedAt: { lt: new Date(new Date(q.day + "T00:00:00+07:00").getTime() + 86400000) } } : {}),
          }, include: { lines: { include: { product: true } } },
        });
        const stockMovements = await tx.movement.findMany({
          where: { eventId, status: "CONFIRMED",
            ...(q.day ? { businessDate: { lte: new Date(q.day + "T00:00:00Z") } } : {}),
            OR: [{ sourceId: { in: stockIds } }, { destinationId: { in: stockIds } }],
          }, include: { lines: { include: { product: true } } },
        });
        const stockBalances = points.filter(p => stockIds.includes(p.id)).map(p => ({
          id: p.id, name: p.name, quantities: {} as Record<string, number>,
        }));
        for (const row of stockBalances) {
          const add = (id: string, amount: number) => { row.quantities[id] = (row.quantities[id] ?? 0) + amount; };
          for (const receipt of receipts) if (receipt.stockPointId === row.id)
            for (const line of receipt.lines) add(line.productId, line.quantity);
          for (const movement of stockMovements) for (const line of movement.lines) {
            if (movement.sourceId === row.id) add(line.productId, -line.quantity);
            if (movement.kind === "TRANSFER" && movement.destinationId === row.id) add(line.productId, line.quantity);
          }
        }
        const bars = points.filter(point => point.kind === "BAR" && (!visiblePoints || visiblePoints.has(point.id)));
        const previousCounts = q.day ? await tx.inventoryCount.findMany({
          where: {
            eventId,
            pointId: { in: bars.map(bar => bar.id) },
            businessDate: new Date(Date.parse(q.day + "T00:00:00Z") - 86400000),
          },
          include: { product: true },
        }) : [];
        const latestCounts = new Map<string, (typeof previousCounts)[number]>();
        for (const count of previousCounts) {
          const key = count.pointId + ":" + count.productId;
          const previous = latestCounts.get(key);
          if (!previous || countRoundOrder(count.round) > countRoundOrder(previous.round) ||
              (countRoundOrder(count.round) === countRoundOrder(previous.round) && count.updatedAt > previous.updatedAt)) {
            latestCounts.set(key, count);
          }
        }
        const products = [
          ...new Map(
            [
              ...links.map((l) => l.product),
              ...Array.from(latestCounts.values(), count => count.product),
              ...history.flatMap((h) => h.lines.map((l) => l.product)),
              ...receipts.flatMap(r => r.lines.map(l => l.product)),
              ...stockMovements.flatMap(m => m.lines.map(l => l.product)),
            ].map((p) => [p.id, p]),
          ).values(),
        ];
        const allocations = bars.map(point => ({
          id: point.id,
          name: point.name,
          quantities: {} as Record<string, number>,
          carryIn: {} as Record<string, number>,
          missingVolume: {} as Record<string, boolean>,
        }));
        for (const count of latestCounts.values()) {
          const row = allocations.find(bar => bar.id === count.pointId)!;
          const ml = Number(count.wetMl);
          if (ml > 0 && !count.product.volumeMl) {
            row.missingVolume[count.productId] = true;
            continue;
          }
          const remaining = count.dryUnits + count.wetUnits + (ml ? ml / count.product.volumeMl! : 0);
          row.carryIn[count.productId] = remaining;
          row.quantities[count.productId] = remaining;
        }
        const depletion = new Map<
          string,
          {
            id: string;
            point: (typeof points)[number];
            product: (typeof products)[number];
            issue: number;
            damage: number;
            loss: number;
          }
        >();
        for (const m of history) {
          if (m.status !== "CONFIRMED") continue;
          for (const l of m.lines) {
            if (m.kind === "TRANSFER") {
              for (const row of allocations) {
                if (row.id === m.sourceId)
                  row.quantities[l.productId] =
                    (row.quantities[l.productId] ?? 0) - l.quantity;
                if (row.id === m.destinationId)
                  row.quantities[l.productId] =
                    (row.quantities[l.productId] ?? 0) + l.quantity;
              }
            } else if (!visiblePoints || visiblePoints.has(m.sourceId)) {
              const key = m.sourceId + ":" + l.productId;
              const point = points.find((p) => p.id === m.sourceId)!;
              const row = depletion.get(key) ?? {
                id: key,
                point,
                product: l.product,
                issue: 0,
                damage: 0,
                loss: 0,
              };
              if (m.kind === "ISSUE") row.issue += l.quantity;
              if (m.kind === "DAMAGE") row.damage += l.quantity;
              if (m.kind === "LOSS") row.loss += l.quantity;
              depletion.set(key, row);
            }
          }
        }
        const inventory = await pointInventory(tx, eventId, allowed ?? points.map(p => p.id));
        return {
          receivedProductIds: inventory.receivedProductIds,
          available: inventory.available,
          sameStockBarsOnly: (await tx.membership.findUnique({ where: { eventId_userId: { eventId, userId: u.id } } }))?.role === "HEAD_BAR",
          catalog: links.map((l) => l.product),
          allPoints: allowed === null,
          points,
          managedPointIds: allowed ?? points.map((p) => p.id),
          products,
          history: history.map((m) => ({
            ...m,
            businessDate: m.businessDate.toISOString().slice(0, 10),
            canEdit: !allowed || allowed.includes(m.sourceId),
            canConfirm:
              m.kind === "TRANSFER" &&
              m.status === "PENDING" &&
              Boolean(m.destinationId) &&
              (!allowed || allowed.includes(m.destinationId!)),
          })),
          allocations,
          viewAllBars: allowed === null,
          stockBalances,
          depletion: [...depletion.values()],
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  @Post() async create(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Body() body: unknown,
  ) {
    this.s.mutation(r);
    const u = await this.s.actor(r);
    const d = parse(input.extend({ requestId: z.string().uuid() }), body);
    const hash = createHash("sha256").update(JSON.stringify(d)).digest("hex");
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      const allowed = await this.scope(tx, eventId, u.id, true);
      this.access(allowed, d.sourceId);
      await this.points(tx, eventId, d);
      await this.transferScope(tx, eventId, u.id, d);
      const old = await tx.movement.findUnique({
        where: { requestId: d.requestId },
      });
      if (old) {
        if (
          old.eventId !== eventId ||
          old.createdById !== u.id ||
          old.requestHash !== hash
        )
          throw new ConflictException("คำขอนี้บันทึกแล้ว กรุณาโหลดใหม่");
        return { id: old.id, code: old.code };
      }
      if (d.kind === "TRANSFER" && d.lines.some(l => l.secondaryQuantity !== 0))
        throw new BadRequestException("การโอนใช้จำนวนเต็มหน่วยหลักเท่านั้น");
      const lines = await this.lines(tx, eventId, d.lines, []);
      if (d.kind === "TRANSFER") await assertTransferAvailable(tx, eventId, d.sourceId, lines);
      return tx.movement.create({
        data: {
          eventId,
          kind: d.kind,
          status: d.kind === "TRANSFER" ? "PENDING" : "CONFIRMED",
          sourceId: d.sourceId,
          destinationId: d.destinationId,
          businessDate: new Date(d.businessDate + "T00:00:00Z"),
          occurredAt: new Date(d.occurredAt),
          reason: d.reason,
          requestId: d.requestId,
          requestHash: hash,
          createdById: u.id,
          updatedById: u.id,
          lines: { create: lines },
        },
        select: { id: true, code: true },
      });
    });
  }
  @Put(":id") async update(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    this.s.mutation(r);
    const u = await this.s.actor(r);
    const d = parse(
      input.extend({ version: z.number().int().positive() }),
      body,
    );
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      const allowed = await this.scope(tx, eventId, u.id, true);
      const old = await tx.movement.findFirst({
        where: { id, eventId },
        include: { lines: true },
      });
      if (!old) throw new NotFoundException("ไม่พบรายการ");
      this.access(allowed, old.sourceId);
      this.access(allowed, d.sourceId);
      if (old.version !== d.version)
        throw new ConflictException("รายการถูกแก้ไขแล้ว กรุณาโหลดใหม่");
      if (old.kind !== d.kind)
        throw new BadRequestException(
          "เปลี่ยนประเภทรายการไม่ได้ ให้ลบและสร้างใหม่",
        );
      await this.points(tx, eventId, d);
      await this.transferScope(tx, eventId, u.id, d);
      if (d.kind === "TRANSFER" && d.lines.some(l => l.secondaryQuantity !== 0 &&
        !old.lines.some(previous => previous.productId === l.productId &&
          previous.quantity === l.primaryQuantity * l.unitsPerPrimary + l.secondaryQuantity)))
        throw new BadRequestException("การโอนใช้จำนวนเต็มหน่วยหลักเท่านั้น");
      const lines = await this.lines(
        tx,
        eventId,
        d.lines,
        old.lines.map((l) => l.productId),
      );
      if (d.kind === "TRANSFER") await assertTransferAvailable(tx, eventId, d.sourceId, lines, id);
      await tx.movementLine.deleteMany({ where: { movementId: id } });
      return tx.movement.update({
        where: { id },
        data: {
          sourceId: d.sourceId,
          destinationId: d.destinationId,
          businessDate: new Date(d.businessDate + "T00:00:00Z"),
          occurredAt: new Date(d.occurredAt),
          reason: d.reason,
          status: d.kind === "TRANSFER" ? "PENDING" : "CONFIRMED",
          confirmedById: null,
          confirmedAt: null,
          updatedById: u.id,
          version: { increment: 1 },
          lines: { create: lines },
        },
        select: { id: true, code: true },
      });
    });
  }
  @Post(":id/confirm") async confirm(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    this.s.mutation(r);
    const u = await this.s.actor(r);
    const d = parse(versionInput, body);
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      const allowed = await this.scope(tx, eventId, u.id, true);
      const m = await tx.movement.findFirst({
        where: { id, eventId },
        include: { lines: true },
      });
      if (!m) throw new NotFoundException("ไม่พบรายการ");
      if (m.kind !== "TRANSFER" || !m.destinationId)
        throw new BadRequestException("ยืนยันได้เฉพาะการโอน");
      this.access(allowed, m.destinationId);
      if (m.status === "CONFIRMED" && m.version === d.version + 1)
        return { ok: true };
      if (m.status !== "PENDING" || m.version !== d.version)
        throw new ConflictException("รายการเปลี่ยนแล้ว กรุณาโหลดใหม่");
      if (!m.lines.length)
        throw new BadRequestException("ไม่มีสินค้าให้ยืนยัน กรุณาแก้ไขรายการ");
      await assertTransferAvailable(tx, eventId, m.sourceId, m.lines, id);
      await tx.movement.update({
        where: { id },
        data: {
          status: "CONFIRMED",
          confirmedById: u.id,
          confirmedAt: new Date(),
          version: { increment: 1 },
        },
      });
      return { ok: true };
    });
  }
  @Delete(":id") async remove(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    this.s.mutation(r);
    const u = await this.s.actor(r);
    const d = parse(versionInput, body);
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      const allowed = await this.scope(tx, eventId, u.id, true);
      const m = await tx.movement.findFirst({ where: { id, eventId } });
      if (!m) throw new NotFoundException("ไม่พบรายการ");
      this.access(allowed, m.sourceId);
      if (m.version !== d.version)
        throw new ConflictException("รายการถูกแก้ไขแล้ว กรุณาโหลดใหม่");
      await tx.movement.delete({ where: { id } });
      return { ok: true };
    });
  }
}
