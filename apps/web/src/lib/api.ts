export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch("/api/v1" + path, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Stockflow": "1" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== "/auth/login")
      window.dispatchEvent(new Event("session-expired"));
    throw new ApiError(
      Array.isArray(data.message)
        ? data.message.join(" · ")
        : (data.message ?? "เกิดข้อผิดพลาด กรุณาลองใหม่"),
      response.status,
    );
  }
  return data as T;
}
export type SystemRole = "MANAGER" | "HEAD";
export type EventRole = "HEAD_STOCK" | "HEAD_BAR" | "ASSISTANT" | "HEAD_MANPOWER";
export interface User {
  id: string;
  username: string;
  nickname: string;
  fullName: string;
  phone: string;
  line: string;
  role: SystemRole;
}
export interface EventDetails {
  venue: string;
  startDate: string | null;
  endDate: string | null;
  dayCount: number | null;
}
export interface EventInfo extends EventDetails {
  coverImage?: string | null;
  pendingReceipts: number;
  id: string;
  name: string;
  memberships: { role: EventRole }[];
}
export interface Point {
  primaryStockId?: string | null;
  id: string;
  name: string;
  kind: "BAR" | "STOCK" | "CONTROL_CENTER";
}
export interface Member {
  id: string;
  userId: string;
  user: User;
  role: EventRole;
  assignments: { pointId: string }[];
}
export interface Team extends EventDetails {
  id: string;
  name: string;
  points: Point[];
  memberships: Member[];
}
export interface Workspace {
  overviewPoints: Point[];
  overviewMembers: {
    id: string;
    role: EventRole;
    user: { nickname: string; fullName: string };
    assignments: { pointId: string }[];
  }[];
  event: { id: string; name: string } & EventDetails;
  role: EventRole;
  points: Point[];
  allPoints: boolean;
}
export const roleName: Record<EventRole, string> = {
  ASSISTANT: "Assistant",
  HEAD_MANPOWER: "Head Manpower",
  HEAD_STOCK: "Head Stock",
  HEAD_BAR: "Head Bar",
};
export const value = (d: FormData, k: string) => String(d.get(k) ?? "");

export const managesEvent = (role: EventRole) => role === "ASSISTANT" || role === "HEAD_MANPOWER";
export const pointKindName: Record<Point["kind"],string> = {BAR:"Bar", STOCK:"Stock", CONTROL_CENTER:"Control Center"};

export const eventRoleOrder: Record<EventRole, number> = {
  ASSISTANT: 0, HEAD_MANPOWER: 1, HEAD_STOCK: 2, HEAD_BAR: 3,
};
export function compareEventMembers(
  a: { role: EventRole; user: { nickname: string } },
  b: { role: EventRole; user: { nickname: string } },
) {
  return eventRoleOrder[a.role] - eventRoleOrder[b.role] || a.user.nickname.localeCompare(b.user.nickname, "th", {numeric:true});
}
