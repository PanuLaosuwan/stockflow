import { z } from "zod";
// Covers are normalized to JPEG by the upload UI, capped at 256 KiB.
const coverImage = z.string().max(350000).refine(value => {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[1]!, 'base64');
  return bytes.length > 4 && bytes.length <= 262144
    && bytes.toString('base64') === match[1]
    && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
}, 'รูปปกต้องเป็น JPEG ขนาดไม่เกิน 256 KB').nullable().optional();
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "วันที่ต้องเป็น YYYY-MM-DD")
  .refine((value) => {
    const d = new Date(value + "T00:00:00.000Z");
    return (
      Number.isFinite(d.getTime()) &&
      d.toISOString().slice(0, 10) === value &&
      Number(value.slice(0, 4)) >= 1
    );
  }, "วันที่ไม่ถูกต้อง");
export const eventInput = z
  .object({
    coverImage,
    name: z.string().trim().min(1, "กรุณากรอกชื่อ Event"),
    venue: z.string().trim().min(1, "กรุณากรอกสถานที่"),
    startDate: isoDate,
    endDate: isoDate,
  })
  .strict()
  .refine((d) => d.endDate >= d.startDate, {
    message: "วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม",
    path: ["endDate"],
  });
export function eventDetails<
  T extends { venue: string; startDate: Date | null; endDate: Date | null },
>(event: T) {
  return {
    ...event,
    startDate: event.startDate?.toISOString().slice(0, 10) ?? null,
    endDate: event.endDate?.toISOString().slice(0, 10) ?? null,
    dayCount:
      event.startDate && event.endDate
        ? Math.round(
            (event.endDate.getTime() - event.startDate.getTime()) / 86400000,
          ) + 1
        : null,
  };
}
