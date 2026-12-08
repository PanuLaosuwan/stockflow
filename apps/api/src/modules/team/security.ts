import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { BadRequestException } from "@nestjs/common";
import { z } from "zod";
const scrypt = promisify(scryptCallback);
export const credential = z
  .string()
  .refine((s) => Array.from(s).length >= 4, "อย่างน้อย 4 ตัวอักษร");
export const userInput = z
  .object({
    username: credential,
    password: credential.optional(),
    nickname: z.string().trim().min(1),
    fullName: z.string().trim().default(""),
    phone: z.string().default(""),
    line: z.string().default(""),
    role: z.enum(["MANAGER", "HEAD"]),
  })
  .strict();
export function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success)
    throw new BadRequestException(
      r.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join(" · "),
    );
  return r.data;
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const actual = (await scrypt(password, salt!, 64)) as Buffer;
  const expected = Buffer.from(hash!, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const publicUser = {
  id: true,
  username: true,
  nickname: true,
  fullName: true,
  phone: true,
  line: true,
  role: true,
} as const;
