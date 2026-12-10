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
    unitsPerPrimary: z.number().int().min(1).max(MAX),
  })
  .strict();
const receiptInput = z
  .object({
    stockPointId: z.string().uuid(),
    receivedAt: z.iso.datetime({ offset: true }),
    note: z.string().trim().max(4000).default(""),
    lines: z.array(lineInput).min(1).max(500),
  })
  .strict();
const createInput = receiptInput.extend({ requestId: z.string().uuid() });
const updateInput = receiptInput.extend({
  version: z.number().int().positive(),
});
const include = {
  stock: { select: { id: true, name: true } },
  createdBy: { select: { nickname: true } },
  updatedBy: { select: { nickname: true } },
  lines: { orderBy: { position: "asc" as const }, include: { product: true } },
};
const dayOf = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
@Controller("events/:eventId/receipts")
export class ReceiptsController {
  constructor(private readonly s: TeamService) {}
  async scope(tx: Prisma.TransactionClient, userId: string, eventId: string) {
    const member = await tx.membership.findUnique({
      where: { eventId_userId: { eventId, userId } },
      include: { assignments: true },
    });
    if (
      !member ||
      !["ASSISTANT", "HEAD_MANPOWER", "HEAD_STOCK"].includes(member.role)
    )
      throw new ForbiddenException("ไม่มีสิทธิ์รับสินค้าใน Event นี้");
    return member.role === "HEAD_STOCK"
      ? member.assignments.map((a) => a.pointId)
      : null;
  }
  async stock(
    tx: Prisma.TransactionClient,
    eventId: string,
    pointId: string,
    allowed: string[] | null,
  ) {
    if (allowed && !allowed.includes(pointId))
      throw new ForbiddenException("จัดการได้เฉพาะ Stock ที่ได้รับมอบหมาย");
    if (
      !(await tx.point.findFirst({
        where: { id: pointId, eventId, kind: "STOCK" },
      }))
    )
      throw new BadRequestException("กรุณาเลือกจุด Stock ใน Event นี้");
  }
  @Get() async list(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Query() query: unknown,
  ) {
    const u = await this.s.actor(r);
    const q = parse(
      z
        .object({
          stockPointId: z.string().uuid().optional(),
          day: z.iso.date().optional(),
        })
        .strict(),
      query,
    );
    return this.s.db.$transaction(
      async (tx) => {
        const allowed = await this.scope(tx, u.id, eventId);
        if (q.stockPointId)
          await this.stock(tx, eventId, q.stockPointId, allowed);
        const stocks = await tx.point.findMany({
          where: {
            eventId,
            kind: "STOCK",
            ...(allowed ? { id: { in: allowed } } : {}),
          },
          orderBy: { name: "asc" },
        });
        const productLinks = await tx.eventProduct.findMany({
          where: { eventId },
          include: { product: true },
          orderBy: [{ position: "asc" }, { productId: "asc" }],
        });
        const products = productLinks.map((p) => p.product);
        const from = q.day ? new Date(`${q.day}T00:00:00+07:00`) : null;
        const receipts = await tx.receipt.findMany({
          where: {
            eventId,
            stockPointId: q.stockPointId ?? { in: stocks.map((p) => p.id) },
            ...(from
              ? {
                  receivedAt: {
                    gte: from,
                    lt: new Date(from.getTime() + 86400000),
                  },
                }
              : {}),
          },
          include,
          orderBy: [{ receivedAt: "desc" }, { code: "desc" }],
        });
        const summary = new Map<
          string,
          {
            id: string;
            product: (typeof products)[number];
            quantity: number;
            receiptCount: number;
          }
        >();
        for (const receipt of receipts)
          for (const line of receipt.lines) {
            const row = summary.get(line.productId) ?? {
              id: line.productId,
              product: line.product,
              quantity: 0,
              receiptCount: 0,
            };
            row.quantity += line.quantity;
            row.receiptCount++;
            summary.set(line.productId, row);
          }
        const order = new Map(productLinks.map((p, i) => [p.productId, i]));
        return {
          stocks,
          products,
          receipts: receipts.map((receipt) => ({
            ...receipt,
            receivedDay: dayOf(receipt.receivedAt),
          })),
          summary: [...summary.values()].sort(
            (a, b) =>
              (order.get(a.id) ?? MAX) - (order.get(b.id) ?? MAX) ||
              a.product.code - b.product.code,
          ),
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
    const d = parse(createInput, body);
    const hash = createHash("sha256").update(JSON.stringify(d)).digest("hex");
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      const allowed = await this.scope(tx, u.id, eventId);
      await this.stock(tx, eventId, d.stockPointId, allowed);
      const existing = await tx.receipt.findUnique({
        where: { requestId: d.requestId },
      });
      if (existing) {
        if (
          existing.eventId !== eventId ||
          existing.createdById !== u.id ||
          existing.requestHash !== hash
        )
          throw new ConflictException(
            "คำขอนี้เคยบันทึกแล้ว กรุณาโหลดประวัติใหม่",
          );
        return { id: existing.id, code: existing.code };
      }
      const lines = await this.lines(tx, eventId, d.lines, []);
      return tx.receipt.create({
        data: {
          eventId,
          stockPointId: d.stockPointId,
          receivedAt: new Date(d.receivedAt),
          note: d.note,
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
  async lines(
    tx: Prisma.TransactionClient,
    eventId: string,
    lines: z.infer<typeof lineInput>[],
    existing: string[],
  ) {
    const ids = lines.map((l) => l.productId);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException("สินค้าในใบรับต้องไม่ซ้ำกัน");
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
    return lines.map((line, position) => {
      const product = products.find((p) => p.id === line.productId);
      if (!product) throw new BadRequestException("ไม่พบสินค้า กรุณาโหลดใหม่");
      if (line.unitsPerPrimary !== product.unitsPerPrimary)
        throw new ConflictException(
          "หน่วยสินค้าถูกแก้ไข กรุณาโหลดใหม่ก่อนบันทึก",
        );
      if (!product.secondaryUnit && line.secondaryQuantity !== 0) throw new BadRequestException("สินค้านี้ไม่มีหน่วยรอง กรุณากรอกเฉพาะหน่วยหลัก");
      const quantity =
        line.primaryQuantity * product.unitsPerPrimary + line.secondaryQuantity;
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX)
        throw new BadRequestException(
          "จำนวนรับต้องมากกว่า 0 และไม่เกิน 2,147,483,647 หน่วยย่อย",
        );
      return { productId: line.productId, quantity, position };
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
    const d = parse(updateInput, body);
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      const allowed = await this.scope(tx, u.id, eventId);
      const old = await tx.receipt.findFirst({
        where: { id, eventId },
        include: { lines: true },
      });
      if (!old) throw new NotFoundException("ไม่พบใบรับ");
      await this.stock(tx, eventId, old.stockPointId, allowed);
      await this.stock(tx, eventId, d.stockPointId, allowed);
      if (old.version !== d.version)
        throw new ConflictException("ใบรับถูกแก้ไขแล้ว กรุณาโหลดใหม่");
      const lines = await this.lines(
        tx,
        eventId,
        d.lines,
        old.lines.map((l) => l.productId),
      );
      await tx.receiptLine.deleteMany({ where: { receiptId: id } });
      return tx.receipt.update({
        where: { id },
        data: {
          stockPointId: d.stockPointId,
          receivedAt: new Date(d.receivedAt),
          note: d.note,
          updatedById: u.id,
          version: { increment: 1 },
          lines: { create: lines },
        },
        select: { id: true, code: true },
      });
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
    const d = parse(
      z.object({ version: z.number().int().positive() }).strict(),
      body,
    );
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      const allowed = await this.scope(tx, u.id, eventId);
      const old = await tx.receipt.findFirst({ where: { id, eventId } });
      if (!old) throw new NotFoundException("ไม่พบใบรับ");
      await this.stock(tx, eventId, old.stockPointId, allowed);
      if (old.version !== d.version)
        throw new ConflictException("ใบรับถูกแก้ไขแล้ว กรุณาโหลดใหม่ก่อนลบ");
      await tx.receipt.delete({ where: { id } });
      return { ok: true };
    });
  }
}
