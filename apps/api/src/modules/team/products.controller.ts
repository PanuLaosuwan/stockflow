import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  ForbiddenException,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { TeamService } from "./team.service.js";
import { parse } from "./security.js";
import type { Prisma } from "../../generated/prisma/client.js";
const input = z
  .object({
    name: z.string().trim().min(1),
    category: z.enum([
      "เบียร์",
      "เหล้า",
      "มิกเซอร์",
      "น้ำเปล่า",
      "บรรจุภัณฑ์",
      "ของแจก",
      "merchandise",
      "ไซรัป",
      "อื่นๆ",
    ]),
    primaryUnit: z.enum(["ถาด", "แพค", "ขวด", "ชิ้น", "ลัง", "กล่อง", "ถุง"]),
    secondaryUnit: z.enum(["", "กระป๋อง", "ขวด", "ชิ้น"]).nullish(),
    unitsPerPrimary: z.number().int().min(1).max(2147483647).optional(),
    volumeMl: z.number().finite().positive().nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.secondaryUnit && data.unitsPerPrimary === undefined)
      ctx.addIssue({code:'custom',path:['unitsPerPrimary'],message:'กรุณาระบุจำนวนหน่วยรองต่อหน่วยหลัก'});
    if (!data.secondaryUnit && data.unitsPerPrimary !== undefined && data.unitsPerPrimary !== 1)
      ctx.addIssue({code:'custom',path:['unitsPerPrimary'],message:'สินค้าที่ไม่มีหน่วยรองต้องใช้ตัวคูณ 1'});
  })
  .transform(data => ({...data,secondaryUnit:data.secondaryUnit ?? '',unitsPerPrimary:data.unitsPerPrimary ?? 1}));
@Controller()
export class ProductsController {
  constructor(private readonly s: TeamService) {}
  async member(
    r: Request,
    eventId: string,
    assistant = false,
    tx: Prisma.TransactionClient = this.s.db,
  ) {
    const u = await this.s.actor(r);
    const m = await tx.membership.findUnique({
      where: { eventId_userId: { eventId, userId: u.id } },
    });
    if (
      !m ||
      (assistant && m.role !== "ASSISTANT" && m.role !== "HEAD_MANPOWER")
    )
      throw new ForbiddenException(
        "เฉพาะ Assistant หรือ Head Manpower ของ Event นี้เท่านั้นที่จัดรายการสินค้าได้",
      );
    return m;
  }
  @Get("products") async list(@Req() r: Request) {
    await this.s.actor(r, true);
    return this.s.db.product.findMany({
      orderBy: { code: "asc" },
      include: { _count: { select: { events: true } } },
    });
  }
  @Get("products/:id/impact") async impact(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    await this.s.actor(r, true);
    const [links, history, movements, counts] = await Promise.all([
      this.s.db.eventProduct.findMany({
        where: { productId: id },
        select: { event: { select: { id: true, name: true } } },
      }),
      this.s.db.receiptLine.findMany({
        where: { productId: id },
        select: {
          receipt: { select: { event: { select: { id: true, name: true } } } },
        },
      }),
      this.s.db.movementLine.findMany({
        where: { productId: id },
        select: {
          movement: { select: { event: { select: { id: true, name: true } } } },
        },
      }),
      this.s.db.inventoryCount.findMany({ where: { productId: id }, select: { event: { select: { id: true, name: true } } } }),
    ]);
    return [
      ...new Map(
        [
          ...links,
          ...counts,
          ...history.map((line) => ({ event: line.receipt.event })),
          ...movements.map((line) => ({ event: line.movement.event })),
        ].map((link) => [link.event.id, link]),
      ).values(),
    ];
  }
  @Post("products") async create(@Req() r: Request, @Body() b: unknown) {
    this.s.mutation(r);
    await this.s.actor(r, true);
    return this.s.db.product.create({ data: parse(input, b) });
  }
  @Put("products/:id") async update(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    this.s.mutation(r);
    await this.s.actor(r, true);
    const data = parse(input, b);
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      if (!(await tx.product.findUnique({ where: { id } })))
        throw new NotFoundException("ไม่พบสินค้า");
      return tx.product.update({ where: { id }, data });
    });
  }
  @Delete("products/:id") async remove(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    this.s.mutation(r);
    await this.s.actor(r, true);
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      await tx.product.deleteMany({ where: { id } });
      return { ok: true };
    });
  }
  @Get("events/:eventId/products") async eventList(
    @Req() r: Request,
    @Param("eventId") eventId: string,
  ) {
    await this.member(r, eventId);
    return this.s.db.eventProduct.findMany({
      where: { eventId },
      orderBy: [{ position: "asc" }, { productId: "asc" }],
      include: { product: true },
    });
  }
  @Get("events/:eventId/product-catalog") async catalog(
    @Req() r: Request,
    @Param("eventId") eventId: string,
  ) {
    await this.member(r, eventId, true);
    return this.s.db.product.findMany({ orderBy: { code: "asc" } });
  }
  @Post("events/:eventId/products/new") async createInEvent(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Body() b: unknown,
  ) {
    this.s.mutation(r);
    const data = parse(input, b);
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      await this.member(r, eventId, true, tx);
      const product = await tx.product.create({ data });
      const last = await tx.eventProduct.aggregate({
        where: { eventId },
        _max: { position: true },
      });
      await tx.eventProduct.create({
        data: {
          eventId,
          productId: product.id,
          position: (last._max.position ?? -1) + 1,
        },
      });
      return product;
    });
  }
  @Post("events/:eventId/products") async add(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Body() b: unknown,
  ) {
    this.s.mutation(r);
    const { productIds } = parse(
      z.object({ productIds: z.array(z.string().uuid()).min(1) }).strict(),
      b,
    );
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      await this.member(r, eventId, true, tx);
      const ids = [...new Set(productIds)];
      if (
        (await tx.product.count({ where: { id: { in: ids } } })) !== ids.length
      )
        throw new NotFoundException("มีสินค้าที่ถูกลบแล้ว กรุณาโหลดใหม่");
      const last = await tx.eventProduct.aggregate({
        where: { eventId },
        _max: { position: true },
      });
      await tx.eventProduct.createMany({
        data: ids.map((productId, i) => ({
          eventId,
          productId,
          position: (last._max.position ?? -1) + 1 + i,
        })),
        skipDuplicates: true,
      });
      return { ok: true };
    });
  }
  @Put("events/:eventId/products/order") async order(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Body() b: unknown,
  ) {
    this.s.mutation(r);
    const { productIds } = parse(
      z.object({ productIds: z.array(z.string().uuid()) }).strict(),
      b,
    );
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      await this.member(r, eventId, true, tx);
      const rows = await tx.eventProduct.findMany({ where: { eventId } });
      if (
        new Set(productIds).size !== productIds.length ||
        rows.length !== productIds.length ||
        rows.some((x) => !productIds.includes(x.productId))
      )
        throw new ConflictException("รายการสินค้าเปลี่ยนแล้ว กรุณาโหลดใหม่");
      for (const [position, productId] of productIds.entries())
        await tx.eventProduct.update({
          where: { eventId_productId: { eventId, productId } },
          data: { position },
        });
      return { ok: true };
    });
  }
  @Delete("events/:eventId/products/:productId") async detach(
    @Req() r: Request,
    @Param("eventId") eventId: string,
    @Param("productId") productId: string,
  ) {
    this.s.mutation(r);
    return this.s.db.$transaction(async (tx) => {
      await this.s.lock(tx);
      await this.member(r, eventId, true, tx);
      await tx.eventProduct.deleteMany({ where: { eventId, productId } });
      return { ok: true };
    });
  }
}
