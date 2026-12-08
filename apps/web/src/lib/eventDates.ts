export function formatEventDate(value: string | null | undefined): string {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}
export function parseEventDate(value: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`,
    d = new Date(iso + "T00:00:00.000Z");
  return Number(m[3]) >= 1 &&
    Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}
export function eventDayCount(start: string, end: string): number | null {
  const a = parseEventDate(start),
    b = parseEventDate(end);
  return a && b && b >= a
    ? (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000 +
        1
    : null;
}
export function eventSummary(e: {
  venue: string;
  startDate: string | null;
  endDate: string | null;
  dayCount: number | null;
}): string {
  return [
    e.venue,
    e.startDate && e.endDate
      ? `${formatEventDate(e.startDate)} – ${formatEventDate(e.endDate)}`
      : "ยังไม่ระบุวันที่",
    e.dayCount == null ? "" : `${e.dayCount} วัน`,
  ]
    .filter(Boolean)
    .join(" · ");
}
