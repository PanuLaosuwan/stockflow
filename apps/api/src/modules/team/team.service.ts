import { eventInput, eventDetails } from "./event-details.js";
import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  type OnModuleInit,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { PrismaService } from "../../database/prisma.service.js";
import {
  credential,
  digest,
  hashPassword,
  verifyPassword,
  publicUser,
  parse,
  userInput,
} from "./security.js";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
@Injectable()
export class TeamService implements OnModuleInit {
  constructor(readonly db: PrismaService) {}
  readonly cookie = process.env.SESSION_COOKIE ?? "stockflow";
  private attempts = new Map<string, { count: number; until: number }>();
  async onModuleInit() {
    if (!process.env.BOOTSTRAP_PASSWORD) return;
    const username = parse(
      credential,
      process.env.BOOTSTRAP_USERNAME ?? "manager",
    );
    const passwordHash = await hashPassword(
      parse(credential, process.env.BOOTSTRAP_PASSWORD),
    );
    await this.db.$transaction(async (tx) => {
      await this.lock(tx);
      if ((await tx.user.count()) === 0)
        await tx.user.create({
          data: {
            username,
            passwordHash,
            nickname: "Manager",
            fullName: "Manager",
            role: "MANAGER",
          },
        });
    });
  }
  async lock(tx: Prisma.TransactionClient) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(5102026)`;
  }
  mutation(r: Request) {
    if (r.get("x-stockflow") !== "1")
      throw new ForbiddenException("คำขอไม่ถูกต้อง");
  }
  token(r: Request) {
    return (
      (r.headers.cookie ?? "")
        .split(";")
        .map((x) => x.trim())
        .find((x) => x.startsWith(this.cookie + "="))
        ?.slice(this.cookie.length + 1) ?? ""
    );
  }
  async actor(r: Request, manager = false) {
    const session = await this.db.session.findUnique({
      where: { id: digest(this.token(r)) },
      include: { user: true },
    });
    if (!session || session.expiresAt.getTime() < Date.now())
      throw new UnauthorizedException("กรุณาเข้าสู่ระบบ");
    if (manager && session.user.role !== "MANAGER")
      throw new ForbiddenException("เฉพาะ Manager เท่านั้น");
    return session.user;
  }
  async login(r: Request, res: Response, body: unknown) {
    this.mutation(r);
    const d = parse(
      z.object({ username: credential, password: credential }),
      body,
    );
    const key = digest((r.ip ?? "") + "|" + d.username),
      now = Date.now();
    for (const [k, v] of this.attempts)
      if (v.until < now) this.attempts.delete(k);
    const a = this.attempts.get(key) ?? { count: 0, until: now + 15 * 60000 };
    if (a.count >= 10)
      throw new ForbiddenException("ลองใหม่อีกครั้งใน 15 นาที");
    a.count++;
    this.attempts.set(key, a);
    const user = await this.db.user.findUnique({
      where: { username: d.username },
    });
    if (!user || !(await verifyPassword(d.password, user.passwordHash)))
      throw new UnauthorizedException("Username หรือ Password ไม่ถูกต้อง");
    this.attempts.delete(key);
    const token = randomBytes(32).toString("hex");
    await this.db.session.create({
      data: {
        id: digest(token),
        userId: user.id,
        expiresAt: new Date(now + 12 * 3600000),
      },
    });
    res.cookie(this.cookie, token, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.COOKIE_SECURE === "true",
      path: "/",
      maxAge: 12 * 3600000,
    });
    return this.db.user.findUnique({
      where: { id: user.id },
      select: publicUser,
    });
  }
  async logout(r: Request, res: Response) {
    this.mutation(r);
    await this.db.session.deleteMany({ where: { id: digest(this.token(r)) } });
    res.clearCookie(this.cookie, { path: "/" });
    return { ok: true };
  }
  async users(r: Request) {
    await this.actor(r, true);
    return this.db.user.findMany({
      select: publicUser,
      orderBy: { createdAt: "asc" },
    });
  }
  async saveUser(r: Request, body: unknown, id?: string) {
    this.mutation(r);
    await this.actor(r, true);
    const d = parse(userInput, body);
    if (!id && !d.password)
      throw new BadRequestException("กรุณากรอก Password อย่างน้อย 4 ตัวอักษร");
    const { password, ...data } = d;
    const passwordHash = password ? await hashPassword(password) : undefined;
    return this.db.$transaction(async (tx) => {
      await this.lock(tx);
      const duplicate = await tx.user.findUnique({
        where: { username: d.username },
      });
      if (duplicate && duplicate.id !== id)
        throw new ConflictException("Username นี้มีผู้ใช้แล้ว");
      if (!id)
        return tx.user.create({
          data: { ...data, passwordHash: passwordHash! },
          select: publicUser,
        });
      const old = await tx.user.findUnique({ where: { id } });
      if (!old) throw new NotFoundException("ไม่พบผู้ใช้");
      if (
        old.role === "MANAGER" &&
        d.role !== "MANAGER" &&
        (await tx.user.count({ where: { role: "MANAGER" } })) <= 1
      )
        throw new BadRequestException("ต้องเหลือ Manager อย่างน้อยหนึ่งคน");
      if (passwordHash || old.role !== d.role)
        await tx.session.deleteMany({ where: { userId: id } });
      return tx.user.update({
        where: { id },
        data: { ...data, ...(passwordHash ? { passwordHash } : {}) },
        select: publicUser,
      });
    });
  }
  async deleteUser(r: Request, id: string) {
    this.mutation(r);
    await this.actor(r, true);
    return this.db.$transaction(async (tx) => {
      await this.lock(tx);
      const u = await tx.user.findUnique({ where: { id } });
      if (!u) throw new NotFoundException();
      if (
        u.role === "MANAGER" &&
        (await tx.user.count({ where: { role: "MANAGER" } })) <= 1
      )
        throw new BadRequestException("ต้องเหลือ Manager อย่างน้อยหนึ่งคน");
      await tx.user.delete({ where: { id } });
      return { ok: true };
    });
  }
  async events(r: Request) {
    const u = await this.actor(r);
    const events = await this.db.event.findMany({
      where:
        u.role === "MANAGER" ? {} : { memberships: { some: { userId: u.id } } },
      select: {
        id: true,
        name: true,
        venue: true,
        coverImage: true,
        startDate: true,
        endDate: true,
        _count: { select: { movements: { where: {
          kind: "TRANSFER", status: "PENDING", lines: { some: {} },
          OR: [
            { event: { memberships: { some: { userId: u.id, role: { in: ["ASSISTANT", "HEAD_MANPOWER"] } } } } },
            { destination: { kind: "BAR", assignments: { some: { membership: { userId: u.id, role: "HEAD_BAR" } } } } },
            { destination: { kind: "STOCK", assignments: { some: { membership: { userId: u.id, role: "HEAD_STOCK" } } } } },
            { destination: { kind: "BAR", primaryStock: { assignments: { some: { membership: { userId: u.id, role: "HEAD_STOCK" } } } } } },
          ],
        } } } },
        memberships: { where: { userId: u.id }, select: { role: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return events.map(({ _count, ...event }) => ({ ...eventDetails(event), pendingReceipts: _count.movements }));
  }
  async saveEvent(r: Request, body: unknown, id?: string) {
    this.mutation(r);
    await this.actor(r, true);
    const d = parse(eventInput, body);
    const data = {
      ...d,
      startDate: new Date(d.startDate + "T00:00:00.000Z"),
      endDate: new Date(d.endDate + "T00:00:00.000Z"),
    };
    const event = id
      ? await this.db.event.update({ where: { id }, data })
      : await this.db.event.create({ data });
    return eventDetails(event);
  }

  async eventExists(id: string) {
    if (!(await this.db.event.findUnique({ where: { id } })))
      throw new NotFoundException("ไม่พบ Event");
  }
  async team(r: Request, eventId: string) {
    await this.actor(r, true);
    await this.eventExists(eventId);
    const event = await this.db.event.findUniqueOrThrow({
      where: { id: eventId },
      include: {
        points: { orderBy: { name: "asc" } },
        memberships: {
          include: { user: { select: publicUser }, assignments: true },
        },
      },
    });
    return eventDetails(event);
  }
  async savePoint(r: Request, eventId: string, body: unknown, id?: string) {
    this.mutation(r);
    await this.actor(r, true);
    await this.eventExists(eventId);
    const data = parse(
      z
        .object({
          primaryStockId: z.string().uuid().nullable().optional(),
          name: z.string().trim().min(1),
          kind: z.enum(["BAR", "STOCK", "CONTROL_CENTER"]),
        })
        .strict(),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await this.lock(tx);
      if (id && !(await tx.point.findFirst({ where: { id, eventId } })))
        throw new NotFoundException();
      if (data.primaryStockId && (data.kind !== "BAR" || id === data.primaryStockId ||
        !await tx.point.findFirst({ where: { eventId, id: data.primaryStockId, kind: "STOCK" } })))
        throw new BadRequestException("เลือก Stock หลักภายใน Event นี้");
      if (data.kind !== "BAR") data.primaryStockId = null;
      if (id && data.kind !== "STOCK" && await tx.point.count({ where: { eventId, primaryStockId: id } }))
        throw new BadRequestException("ย้ายบาร์ที่ดูแลก่อนเปลี่ยนประเภท Stock");
      if (id) {
        const previous = await tx.point.findUnique({ where: { id } });
        if (previous?.kind !== data.kind && await tx.inventoryCount.count({ where: { eventId, pointId: id } }))
          throw new BadRequestException("จุดนี้มีประวัตินับยอด เปลี่ยนประเภทไม่ได้");
        if (
          previous?.kind !== data.kind &&
          (await tx.movement.count({
            where: { eventId, OR: [{ sourceId: id }, { destinationId: id }] },
          }))
        )
          throw new BadRequestException(
            "จุดนี้มีประวัติเคลื่อนไหวสินค้า กรุณาจัดการประวัติก่อนเปลี่ยนประเภท",
          );
      }
      if (
        id &&
        data.kind !== "STOCK" &&
        (await tx.receipt.count({ where: { stockPointId: id } }))
      )
        throw new BadRequestException(
          "จุดนี้มีประวัติรับสินค้า กรุณาจัดการใบรับก่อนเปลี่ยนประเภท",
        );
      if (
        id &&
        data.kind !== "BAR" &&
        (await tx.assignment.count({
          where: { pointId: id, membership: { role: "HEAD_BAR" } },
        }))
      )
        throw new BadRequestException(
          "นำ Head Bar ออกจากจุดนี้ก่อนเปลี่ยนประเภทจุด",
        );
      if (
        await tx.point.findFirst({
          where: {
            eventId,
            name: data.name,
            ...(id ? { id: { not: id } } : {}),
          },
        })
      )
        throw new ConflictException("ชื่อจุดทำงานซ้ำ");
      return id
        ? tx.point.update({ where: { id }, data })
        : tx.point.create({ data: { ...data, eventId } });
    });
  }
  async saveMember(r: Request, eventId: string, body: unknown) {
    this.mutation(r);
    await this.actor(r, true);
    await this.eventExists(eventId);
    const d = parse(
      z
        .object({
          userId: z.string().uuid(),
          role: z.enum([
            "HEAD_STOCK",
            "HEAD_BAR",
            "ASSISTANT",
            "HEAD_MANPOWER",
          ]),
          pointIds: z.array(z.string().uuid()),
        })
        .strict(),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await this.lock(tx);
      if (!(await tx.user.findUnique({ where: { id: d.userId } })))
        throw new BadRequestException("ไม่พบผู้ใช้");
      const ids = [...new Set(d.pointIds)];
      const points = await tx.point.findMany({
        where: { id: { in: ids }, eventId },
      });
      if (points.length !== ids.length)
        throw new BadRequestException("จุดทำงานไม่อยู่ใน Event นี้");
      if (d.role === "HEAD_BAR" && points.some((p) => p.kind !== "BAR"))
        throw new BadRequestException("Head Bar ดูแลได้เฉพาะ Bar");
      const member = await tx.membership.upsert({
        where: { eventId_userId: { eventId, userId: d.userId } },
        create: { eventId, userId: d.userId, role: d.role },
        update: { role: d.role },
      });
      await tx.assignment.deleteMany({ where: { membershipId: member.id } });
      if (ids.length)
        await tx.assignment.createMany({
          data: ids.map((pointId) => ({ pointId, membershipId: member.id })),
        });
      return member;
    });
  }
  async remove(
    r: Request,
    eventId: string,
    kind: "point" | "member" | "event",
    id: string,
  ) {
    this.mutation(r);
    await this.actor(r, true);
    return this.db.$transaction(async (tx) => {
      await this.lock(tx);
      if (kind === "event")
        await tx.event.deleteMany({ where: { id: eventId } });
      if (kind === "point") {
        if (await tx.point.count({ where: {eventId, primaryStockId: id} }))
          throw new BadRequestException("ย้ายบาร์ที่ดูแลก่อนลบ Stock");
        if (await tx.inventoryCount.count({ where: { eventId, pointId: id } }))
          throw new BadRequestException("จุดนี้มีประวัตินับยอด ลบจุดไม่ได้");
        if (
          await tx.movement.count({
            where: { eventId, OR: [{ sourceId: id }, { destinationId: id }] },
          })
        )
          throw new BadRequestException(
            "จุดนี้มีประวัติเคลื่อนไหวสินค้า กรุณาจัดการประวัติก่อนลบจุด",
          );
        if (await tx.receipt.count({ where: { stockPointId: id, eventId } }))
          throw new BadRequestException(
            "จุดนี้มีประวัติรับสินค้า กรุณาจัดการใบรับก่อนลบจุด",
          );
        await tx.point.deleteMany({ where: { id, eventId } });
      }
      if (kind === "member")
        await tx.membership.deleteMany({ where: { id, eventId } });
      return { ok: true };
    });
  }

  async workspace(r: Request, eventId: string) {
    const u = await this.actor(r);
    const m = await this.db.membership.findUnique({
      where: { eventId_userId: { eventId, userId: u.id } },
      include: {
        assignments: true,
        event: {
          select: {
            id: true,
            name: true,
            venue: true,
        coverImage: true,
            startDate: true,
            endDate: true,
          },
        },
      },
    });
    if (!m) throw new ForbiddenException("ยังไม่ได้รับมอบหมายใน Event นี้");
    const points = await this.db.point.findMany({
      where: {
        eventId,
        ...(m.role === "ASSISTANT" || m.role === "HEAD_MANPOWER"
          ? {}
          : { id: { in: m.assignments.map((a) => a.pointId) } }),
      },
      orderBy: { name: "asc" },
    });
    const [overviewPoints, overviewMembers] = await Promise.all([
      this.db.point.findMany({ where: { eventId }, orderBy: { name: "asc" } }),
      this.db.membership.findMany({
        where: { eventId },
        select: {
          id: true,
          role: true,
          user: { select: { nickname: true, fullName: true } },
          assignments: { select: { pointId: true } },
        },
        orderBy: { user: { nickname: "asc" } },
      }),
    ]);
    return {
      overviewPoints,
      overviewMembers,
      event: eventDetails(m.event),
      role: m.role,
      points,
      allPoints: m.role === "ASSISTANT" || m.role === "HEAD_MANPOWER",
    };
  }
}
