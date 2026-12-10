import { testInventoryRules } from "./test-inventory-rules.mjs";
import { readFileSync } from "node:fs";
import {
  eventDayCount,
  parseEventDate,
  formatEventDate,
} from "../apps/web/src/lib/eventDates.ts";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
const password = "team-test-1234";
const child = spawn(process.execPath, ["dist/main.js"], {
  cwd: new URL("../apps/api/", import.meta.url),
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: "3099",
    PGHOST: "127.0.0.1",
    PGPORT: process.env.STOCKFLOW_TEST_DB_PORT ?? "54329",
    PGUSER: "stockflow",
    PGPASSWORD: "stockflow_local",
    PGDATABASE: "stockflow_team_test",
    BOOTSTRAP_USERNAME: "manager",
    BOOTSTRAP_PASSWORD: password,
    SESSION_COOKIE: "team_test",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let logs = "",
  checks = 0;
child.stdout.on("data", (d) => (logs += d));
child.stderr.on("data", (d) => (logs += d));
const base = "http://127.0.0.1:3099/api/v1";
async function call(
  path,
  method = "GET",
  body,
  cookie = "",
  expected = 200,
  csrf = true,
) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      cookie,
      ...(csrf ? { "x-stockflow": "1" } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const d = await r.json();
  assert.equal(r.status, expected, `${method} ${path}: ${JSON.stringify(d)}`);
  checks++;
  return { data: d, cookie: r.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const eq = (a, b) => {
  assert.deepEqual(a, b);
  checks++;
};
try {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(logs);
    try {
      if ((await fetch(base + "/health")).ok) break;
    } catch {}
    await sleep(100);
  }
  if (child.exitCode !== null) throw new Error(logs);
  const manager = (
    await call(
      "/auth/login",
      "POST",
      { username: "manager", password },
      "",
      201,
    )
  ).cookie;
  await call("/users", "GET", undefined, "", 401);
  await call("/users", "POST", {}, manager, 403, false);
  const u = {
    username: "ไทย",
    password: "1234",
    nickname: "พริก",
    fullName: "ภาณุ เล้าสุรรณ",
    phone: "0812345678",
    line: "prik",
    role: "HEAD",
  };
  // Thai, spaces and punctuation accepted; only minimum length is imposed.
  await call("/users", "POST", u, manager, 400);
  u.username = "พริก 1!";
  const head = (await call("/users", "POST", u, manager, 201)).data;
  eq("passwordHash" in head, false);
  await call("/users", "POST", { ...u, username: "abc" }, manager, 400);
  await call(
    "/users",
    "POST",
    { ...u, username: "abcd", password: "123" },
    manager,
    400,
  );
  await call("/users", "POST", u, manager, 409);
  const hc = (
    await call(
      "/auth/login",
      "POST",
      { username: u.username, password: u.password },
      "",
      201,
    )
  ).cookie;
  await call("/users", "GET", undefined, hc, 403);
  await call("/users", "POST", { ...u, username: "more" }, hc, 403);
  await call("/users/" + head.id, "PUT", u, hc, 403);
  await call("/users/" + head.id, "DELETE", undefined, hc, 403);
  const manager2 = (
    await call(
      "/users",
      "POST",
      { ...u, username: "mgr2", role: "MANAGER" },
      manager,
      201,
    )
  ).data;
  const mc2 = (
    await call(
      "/auth/login",
      "POST",
      { username: "mgr2", password: "1234" },
      "",
      201,
    )
  ).cookie;
  const details = {
    venue: "Bravo BKK",
    startDate: "2027-04-13",
    endDate: "2027-04-15",
  };
  eq(eventDayCount("13/04/2027", "15/04/2027"), 3);
  eq(eventDayCount("13/04/2027", "13/04/2027"), 1);
  eq(eventDayCount("28/02/2028", "01/03/2028"), 3);
  eq(eventDayCount("31/12/2027", "01/01/2028"), 2);
  eq(parseEventDate("29/02/2027"), null);
  eq(eventDayCount("15/04/2027", "13/04/2027"), null);
  eq(formatEventDate("2027-04-13"), "13/04/2027");
  const e1 = (
    await call(
      "/events",
      "POST",
      { name: "งานหนึ่ง", ...details },
      manager,
      201,
    )
  ).data;
  const e2 = (
    await call("/events", "POST", { name: "งานสอง", ...details }, mc2, 201)
  ).data;
  const jpeg = readFileSync(new URL('./fixtures/event-cover.jpg', import.meta.url));
  const cover = 'data:image/jpeg;base64,' + jpeg.toString('base64');
  const updateCover = image => call('/events/'+e1.id,'PUT',{name:e1.name,...details,coverImage:image},manager);
  eq((await updateCover(cover)).data.coverImage,cover);
  eq((await call('/events','GET',undefined,manager)).data.find(e=>e.id===e1.id).coverImage,cover);
  // An old client omitting the optional field must preserve the uploaded cover.
  eq((await call('/events/'+e1.id,'PUT',{name:e1.name,...details},manager)).data.coverImage,cover);
  await call('/events/'+e1.id,'PUT',{name:e1.name,...details,coverImage:cover},hc,403);
  for (const invalid of ['https://example.com/a.jpg','data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,aGVsbG8=']) {
    await call('/events/'+e1.id,'PUT',{name:e1.name,...details,coverImage:invalid},manager,400);
  }
  // Valid JPEG comment segments exercise uploads larger than Express's default 100 KiB limit.
  const comment = Buffer.concat([Buffer.from([255,254,234,98]),Buffer.alloc(60000,32)]);
  const largeJpeg = Buffer.concat([jpeg.subarray(0,2),comment,comment,jpeg.subarray(2)]);
  const largeCover = 'data:image/jpeg;base64,' + largeJpeg.toString('base64');
  eq((await updateCover(largeCover)).data.coverImage,largeCover);
  const oversized = 'data:image/jpeg;base64,' + Buffer.concat([jpeg.subarray(0,2),comment,comment,comment,comment,comment,jpeg.subarray(2)]).toString('base64');
  await call('/events/'+e1.id,'PUT',{name:e1.name,...details,coverImage:oversized},manager,400);
  eq((await updateCover(null)).data.coverImage,null);
  eq((await call('/events','GET',undefined,manager)).data.find(e=>e.id===e1.id).coverImage,null);
  eq(e1.dayCount, 3);
  eq(e1.startDate, "2027-04-13");
  eq(e1.venue, "Bravo BKK");
  await call(
    "/events",
    "POST",
    { name: "invalid", ...details, endDate: "2027-04-12" },
    manager,
    400,
  );
  await call(
    "/events",
    "POST",
    { name: "invalid", ...details, startDate: "2027-02-30" },
    manager,
    400,
  );
  await call(
    "/events",
    "POST",
    { name: "invalid", ...details, dayCount: 99 },
    manager,
    400,
  );
  const edited = (
    await call(
      "/events/" + e1.id,
      "PUT",
      { name: e1.name, ...details, venue: "New venue", endDate: "2027-04-16" },
      manager,
    )
  ).data;
  eq(edited.dayCount, 4);
  eq(
    (await call("/events", "GET", undefined, manager)).data.find(
      (e) => e.id === e1.id,
    ).venue,
    "New venue",
  );
  eq(
    (await call("/events/" + e1.id + "/team", "GET", undefined, manager)).data
      .dayCount,
    4,
  );
  await call(
    "/events/" + e1.id,
    "PUT",
    { name: e1.name, ...details, endDate: "2027-04-01" },
    manager,
    400,
  );
  eq(
    (await call("/events/" + e1.id + "/team", "GET", undefined, manager)).data
      .dayCount,
    4,
  );
  await call("/events", "POST", { name: "forbidden", ...details }, hc, 403);
  await call(`/events/${e1.id}/workspace`, "GET", undefined, manager, 403);
  await call(`/events/${e1.id}/team`, "GET", undefined, mc2);
  await call(`/events/${e1.id}/team`, "GET", undefined, hc, 403);
  const p = async (e, name, kind) =>
    (await call(`/events/${e.id}/points`, "POST", { name, kind }, manager, 201))
      .data;
  const stock = await p(e1, "Stock", "STOCK"),
    a = await p(e1, "Bar A", "BAR"),
    b = await p(e1, "Bar B", "BAR"),
    foreign = await p(e2, "Bar งานสอง", "BAR");
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_BAR", pointIds: [foreign.id] },
    manager,
    400,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_BAR", pointIds: [stock.id] },
    manager,
    400,
  );
  const member = (
    await call(
      `/events/${e1.id}/members`,
      "PUT",
      { userId: head.id, role: "HEAD_BAR", pointIds: [a.id, b.id] },
      manager,
    )
  ).data;
  let w = (await call(`/events/${e1.id}/workspace`, "GET", undefined, hc)).data;
  eq(w.points.map((p) => p.id).sort(), [a.id, b.id].sort());
  eq(w.overviewPoints.length, 3);
  eq(
    w.overviewMembers.some(
      (m) => m.user.nickname === head.nickname && m.role === "HEAD_BAR",
    ),
    true,
  );
  eq(
    w.overviewMembers.some((m) =>
      m.assignments.some((p) => p.pointId === a.id),
    ),
    true,
  );
  eq(
    w.overviewMembers.some(
      (m) => "phone" in m.user || "passwordHash" in m.user,
    ),
    false,
  );
  eq(
    w.overviewPoints.some((p) => p.eventId !== e1.id),
    false,
  );

  await call(
    `/events/${e1.id}/points/${a.id}`,
    "PUT",
    { name: "Stock formerly bar", kind: "STOCK" },
    manager,
    400,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "ASSISTANT", pointIds: [] },
    hc,
    403,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "ASSISTANT", pointIds: [] },
    manager,
  );
  w = (await call(`/events/${e1.id}/workspace`, "GET", undefined, hc)).data;
  eq(w.points.length, 3);
  eq(w.allPoints, true);
  // Products: central permissions and event-specific Assistant scope.
  const productInput = {
    name: "ช้าง 550 ml × 12",
    category: "เบียร์",
    primaryUnit: "ถาด",
    secondaryUnit: "กระป๋อง",
    unitsPerPrimary: 12,
    volumeMl: 550,
  };

  // Movement lifecycle and allocation reconciliation, isolated from other fixtures.
  const movementEvent = (
    await call(
      "/events",
      "POST",
      {
        name: "Movement integration",
        venue: "Test",
        startDate: "2027-04-13",
        endDate: "2027-04-14",
      },
      manager,
      201,
    )
  ).data;
  const moveRoot = `/events/${movementEvent.id}`;
  await call(
    moveRoot + "/members",
    "PUT",
    { userId: head.id, role: "ASSISTANT", pointIds: [] },
    manager,
  );
  const moveStock = (
    await call(
      moveRoot + "/points",
      "POST",
      { name: "Stock", kind: "STOCK" },
      manager,
      201,
    )
  ).data;
  const moveA = (
    await call(
      moveRoot + "/points",
      "POST",
      { name: "Bar A", kind: "BAR" },
      manager,
      201,
    )
  ).data;
  const moveB = (
    await call(
      moveRoot + "/points",
      "POST",
      { name: "Bar B", kind: "BAR" },
      manager,
      201,
    )
  ).data;
  const moveProduct = (
    await call(moveRoot + "/products/new", "POST", { ...productInput, unitsPerPrimary: 1 }, hc, 201)
  ).data;
  const moveBase = moveRoot + "/movements";
  const moveLine = (q) => ({
    productId: moveProduct.id,
    primaryQuantity: q,
    secondaryQuantity: 0,
    unitsPerPrimary: 1,
  });
  const movementBody = (
    sourceId,
    destinationId,
    q,
    businessDate = "2027-04-13",
    kind = "TRANSFER",
  ) => ({
    kind,
    sourceId,
    destinationId,
    businessDate,
    occurredAt: "2027-04-14T00:30:00+07:00",
    reason: "หน้างาน",
    lines: [moveLine(q)],
  });
  async function makeMove(
    sourceId,
    destinationId,
    q,
    day = "2027-04-13",
    kind = "TRANSFER",
  ) {
    const body = {
      ...movementBody(sourceId, destinationId, q, day, kind),
      requestId: randomUUID(),
    };
    const made = (await call(moveBase, "POST", body, hc, 201)).data;
    return { ...made, body };
  }
  const report = async (day) =>
    (await call(moveBase + (day ? "?day=" + day : ""), "GET", undefined, hc))
      .data;
  const net = (r, id) =>
    r.allocations.find((a) => a.id === id)?.quantities[moveProduct.id] ?? 0;
  await call(moveBase, "POST", {
    ...movementBody(moveStock.id, moveA.id, 1), requestId: randomUUID(),
    lines: [{ ...moveLine(1), secondaryQuantity: 1 }],
  }, hc, 400);
  await call(moveBase, "POST", {
    ...movementBody(moveStock.id, moveA.id, 1), requestId: randomUUID(),
    lines: [{ ...moveLine(1), primaryQuantity: 1.5 }],
  }, hc, 400);
  await call(moveBase, "GET", undefined, manager, 403);
  await call(
    moveBase,
    "POST",
    { ...movementBody(moveStock.id, moveA.id, 200), requestId: randomUUID() },
    manager,
    403,
  );
  await call(
    moveBase,
    "POST",
    {
      ...movementBody(moveStock.id, moveStock.id, 200),
      requestId: randomUUID(),
    },
    hc,
    400,
  );
  await call(
    moveBase,
    "POST",
    { ...movementBody(moveStock.id, foreign.id, 200), requestId: randomUUID() },
    hc,
    400,
  );
  for (const reason of [" ", "", undefined]) {
    const optionalReason = (await call(
      moveBase, "POST",
      { ...movementBody(moveStock.id, null, 1, "2027-04-13", "LOSS"),
        reason, requestId: randomUUID() }, hc, 201,
    )).data;
    await call(moveBase + "/" + optionalReason.id, "DELETE", { version: 1 }, hc);
  }
  await call(
    moveBase,
    "POST",
    {
      ...movementBody(moveStock.id, moveA.id, 200),
      lines: [moveLine(1), moveLine(2)],
      requestId: randomUUID(),
    },
    hc,
    400,
  );
  // Transfers require a real receipt before any outgoing reservations.
  await call(moveRoot + "/receipts", "POST", {requestId:randomUUID(),stockPointId:moveStock.id,
    receivedAt:"2027-04-12T10:00:00+07:00",note:"",lines:[moveLine(1000)]},hc,201);
  const firstMove = await makeMove(moveStock.id, moveA.id, 200);
  eq(net(await report(), moveA.id), 0);
  eq(
    (await call(moveBase, "POST", firstMove.body, hc, 201)).data.id,
    firstMove.id,
  );
  eq((await report()).history.length, 1);
  await call(
    moveRoot + "/members",
    "PUT",
    { userId: head.id, role: "HEAD_STOCK", pointIds: [moveStock.id] },
    manager,
  );
  await call(
    moveBase + "/" + firstMove.id + "/confirm",
    "POST",
    { version: 1 },
    hc,
    403,
  );
  await call(
    moveBase,
    "POST",
    {
      ...movementBody(moveA.id, null, 1, "2027-04-13", "ISSUE"),
      requestId: randomUUID(),
    },
    hc,
    403,
  );
  await call(
    moveRoot + "/members",
    "PUT",
    { userId: head.id, role: "HEAD_BAR", pointIds: [moveA.id] },
    manager,
  );
  await Promise.all([
    call(
      moveBase + "/" + firstMove.id + "/confirm",
      "POST",
      { version: 1 },
      hc,
      201,
    ),
    call(
      moveBase + "/" + firstMove.id + "/confirm",
      "POST",
      { version: 1 },
      hc,
      201,
    ),
  ]);
  eq(net(await report(), moveA.id), 200);
  eq((await report()).allocations.length, 1);
  await call(moveBase + "/" + firstMove.id, "DELETE", { version: 2 }, hc, 403);
  eq((await report()).sameStockBarsOnly, true);
  const headBarTransfer = (destinationId) => ({...movementBody(moveA.id,destinationId,1),requestId:randomUUID()});
  await call(moveBase,"POST",headBarTransfer(moveB.id),hc,403); // Unassigned bars are not a shared Stock.
  await call(moveBase,"POST",headBarTransfer(moveStock.id),hc,403);
  for (const bar of [moveA,moveB]) await call(moveRoot+"/points/"+bar.id,"PUT",{name:bar.name,kind:"BAR",primaryStockId:moveStock.id},manager);
  const outbound = await makeMove(moveA.id, moveB.id, 1);
  await call(moveBase+"/"+outbound.id,"PUT",{...movementBody(moveA.id,moveB.id,2),version:1},hc);
  await call(moveBase+"/"+outbound.id,"PUT",{...movementBody(moveA.id,moveStock.id,2),version:2},hc,403);
  await call(moveRoot+"/points/"+moveB.id,"PUT",{name:moveB.name,kind:"BAR",primaryStockId:null},manager);
  await call(moveBase+"/"+outbound.id,"PUT",{...movementBody(moveA.id,moveB.id,2),version:2},hc,403);
  eq((await report()).history.find(m=>m.id===outbound.id).version,2);

  await call(
    moveBase + "/" + outbound.id + "/confirm",
    "POST",
    { version: 1 },
    hc,
    403,
  );
  await call(`/events/${e2.id}/movements`, "GET", undefined, hc, 403);
  await call(
    moveRoot + "/members",
    "PUT",
    { userId: head.id, role: "HEAD_MANPOWER", pointIds: [] },
    manager,
  );
  await call(moveBase + "/" + outbound.id, "DELETE", { version: 2 }, hc);
  await call(moveRoot+"/points/"+moveA.id,"PUT",{name:moveA.name,kind:"BAR",primaryStockId:null},manager);
  eq((await report()).managedPointIds.length, 3);
  const secondMove = await makeMove(moveStock.id, moveB.id, 300);
  const thirdMove = await makeMove(moveStock.id, moveA.id, 100, "2027-04-14");
  const fourthMove = await makeMove(moveStock.id, moveB.id, 200, "2027-04-14");
  const barTransfer = await makeMove(moveA.id, moveB.id, 30, "2027-04-14");
  for (const m of [secondMove, thirdMove, fourthMove, barTransfer])
    await call(
      moveBase + "/" + m.id + "/confirm",
      "POST",
      { version: 1 },
      hc,
      201,
    );
  const stockReturn = await makeMove(moveB.id, moveStock.id, 20, "2027-04-14");
  await call(moveBase+"/"+stockReturn.id+"/confirm","POST",{version:1},hc,201);
  let result = await report();
  eq(net(result, moveA.id), 270);
  eq(net(result, moveB.id), 510);
  eq(
    result.history.find((m) => m.id === firstMove.id).businessDate,
    "2027-04-13",
  );
  eq(net(await report("2027-04-13"), moveA.id), 200);
  eq(net(await report("2027-04-14"), moveA.id), 70);
  eq(net(await report("2027-04-14"), moveB.id), 210);
  eq(
    result.history.find((m) => m.id === firstMove.id).confirmedBy.nickname,
    head.nickname,
  );
  const issue = await makeMove(moveA.id, null, 5, "2027-04-14", "ISSUE");
  const damage = await makeMove(moveA.id, null, 3, "2027-04-14", "DAMAGE");
  const loss = await makeMove(moveA.id, null, 2, "2027-04-14", "LOSS");
  result = await report();
  eq(net(result, moveA.id), 270);
  eq(result.depletion[0].issue, 5);
  eq(result.depletion[0].damage, 3);
  eq(result.depletion[0].loss, 2);
  await call(
    moveBase + "/" + loss.id + "/confirm",
    "POST",
    { version: 1 },
    hc,
    400,
  );
  await call(
    moveBase + "/" + loss.id,
    "PUT",
    { ...movementBody(moveA.id, null, 4, "2027-04-14", "LOSS"), version: 1 },
    hc,
  );
  eq((await report()).depletion[0].loss, 4);
  await call(moveBase + "/" + loss.id, "DELETE", { version: 1 }, hc, 409);
  await call(moveBase + "/" + loss.id, "DELETE", { version: 2 }, hc);
  eq((await report()).depletion[0].loss, 0);
  await call(moveBase,"POST",{...movementBody(moveA.id,moveB.id,9999,"2027-04-14"),requestId:randomUUID()},hc,400);
  eq(net(await report(),moveA.id),270);
  await call(
    moveBase + "/" + firstMove.id,
    "PUT",
    { ...movementBody(moveStock.id, moveA.id, 210), version: 2 },
    hc,
  );
  result = await report();
  eq(net(result, moveA.id), 70);
  eq(result.history.find((m) => m.id === firstMove.id).status, "PENDING");
  eq(result.history.find((m) => m.id === firstMove.id).confirmedBy, null);
  await call(
    moveBase + "/" + firstMove.id + "/confirm",
    "POST",
    { version: 1 },
    hc,
    409,
  );
  await call(
    moveBase + "/" + firstMove.id + "/confirm",
    "POST",
    { version: 3 },
    hc,
    201,
  );
  eq(net(await report(), moveA.id), 280);
  await call(
    moveBase + "/" + firstMove.id,
    "PUT",
    { ...movementBody(moveStock.id, moveA.id, 211), version: 2 },
    hc,
    409,
  );
  await call(moveBase + "/" + firstMove.id, "DELETE", { version: 4 }, hc);
  eq(net(await report(), moveA.id), 70);
  await call(
    moveRoot + "/points/" + moveA.id,
    "DELETE",
    undefined,
    manager,
    400,
  );
  await call(
    moveRoot + "/points/" + moveA.id,
    "PUT",
    { name: "changed", kind: "STOCK" },
    manager,
    400,
  );
  // Stock balances are cumulative, not just the selected day's flows.
  for (const [receivedAt, amount] of [["2027-04-15T00:00:00+07:00", 100]]) {
    await call(moveRoot + "/receipts", "POST", { requestId: randomUUID(), stockPointId: moveStock.id,
      receivedAt, note: "", lines: [moveLine(amount)] }, hc, 201);
  }
  await makeMove(moveStock.id, null, 5, "2027-04-14", "LOSS");
  await makeMove(moveStock.id, moveA.id, 50); // pending: no balance effect
  const stockNet = r => r.stockBalances.find(s => s.id === moveStock.id)?.quantities[moveProduct.id] ?? 0;
  eq(stockNet(await report("2027-04-13")), 700);
  eq(stockNet(await report("2027-04-14")), 415);
  eq(stockNet(await report()), 515);
  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "HEAD_STOCK", pointIds: [moveStock.id] }, manager);
  const stockView = await report();
  eq(stockView.viewAllBars, false);
  eq(stockView.allocations, []);
  eq(stockNet(stockView), 515);
  eq(stockView.history.some(m => m.id === barTransfer.id), false);
  await call(moveBase + "/" + barTransfer.id, "DELETE", { version: 2 }, hc, 403);
  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "HEAD_BAR", pointIds: [moveA.id] }, manager);
  eq((await report()).stockBalances, []);
  eq((await report()).allocations.length, 1);
  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "HEAD_MANPOWER", pointIds: [] }, manager);
  // Physical counts: partial SKU reporting, overwrite/versioning and actual next-day hours.
  const countBase = moveRoot + "/counts";
  const countBody = { pointId: moveA.id, productId: moveProduct.id, businessDate: "2027-04-13",
    round: "H02D1", countedAt: "2027-04-14T02:00:00+07:00", version: 0,
    unitsPerPrimary: 1, dryPrimary: 10, wetPrimary: 2, wetSecondary: 3, wetMl: 0 };
  await call(countBase, "PUT", {...countBody, round:"OPEN", countedAt:undefined, businessDate:"2027-04-12"}, hc);
  await call(countBase + "/batch", "PUT", {pointId:moveA.id,businessDate:"2027-04-12",round:"CLOSE",lines:[{productId:moveProduct.id,unitsPerPrimary:1,version:0,dryPrimary:0}]}, hc);
  await call(countBase, "PUT", {...countBody, countedAt:undefined}, hc, 400);
  // A clock hour belongs to the selected business date, including historical next-day entries.
  const january = { ...countBody, businessDate:"2026-01-01" };
  await call(countBase,"PUT",{...january,round:"H01D1",countedAt:"2026-01-02T01:00:00+07:00"},hc);
  const januaryHour = async () => (await call(countBase+"?businessDate=2026-01-01&round=H01","GET",undefined,hc)).data.counts;
  eq((await januaryHour()).length,1);
  await call(countBase,"PUT",{...january,round:"H01",version:1,dryPrimary:8,countedAt:"2026-01-01T01:00:00+07:00"},hc);
  eq((await januaryHour()).length,1);
  eq((await januaryHour())[0].dryUnits,8);
  await call(countBase,"PUT",{...january,round:"H23",countedAt:"2026-01-01T23:00:00+07:00"},hc);
  await call(countBase,"PUT",{...january,round:"H00",countedAt:"2026-01-01T00:00:00+07:00"},hc);
  const listedHours = (await call(countBase+"?businessDate=2026-01-01","GET",undefined,hc)).data.counts;
  eq(listedHours.map(c => c.round.slice(0,3)), ["H23","H00","H01"]);
  eq(net(await report("2026-01-02"),moveA.id), 13);
  const usageJanuary = (await call(countBase+"?businessDate=2026-01-01&usage=true","GET",undefined,hc)).data;
  eq(usageJanuary.counts,[]);
  const usageWithoutCarry = (await call(countBase+"?businessDate=2027-04-12&usage=true","GET",undefined,hc)).data;
  eq(usageWithoutCarry.counts.find(c => c.pointId === moveA.id && c.productId === moveProduct.id).usageUnits,0);

  await call(countBase+"?businessDate=2026-01-01&usage=true","GET",undefined,manager,403);
  await call(countBase+"?usage=true","GET",undefined,hc,400);

  for (const hour of ["08","07"]) await call(countBase,"PUT",{...january,round:"H"+hour,countedAt:"2026-01-01T"+hour+":00:00+07:00"},hc);
  eq((await call(countBase+"?businessDate=2026-01-01","GET",undefined,hc)).data.counts.map(c => c.round.slice(0,3)),
    ["H08","H23","H00","H01","H07"]);
  eq((await call(countBase+"?businessDate=2026-01-02&round=H01","GET",undefined,hc)).data.counts.length,0);
  const latestCount = (pointId, businessDate, round, cookie=hc, status=200) =>
    call(countBase + "/latest?" + new URLSearchParams({pointId,businessDate,round}), "GET", undefined, cookie, status);
  eq((await latestCount(moveA.id,"2026-01-01","H01")).data.map(row => row.round), ["H00"]);
  eq((await latestCount(moveA.id,"2026-01-02","OPEN")).data.map(row => row.round), ["H07"]);
  eq((await latestCount(moveA.id,"2026-01-01","OPEN")).data, []);
  eq((await latestCount(moveB.id,"2026-01-02","OPEN")).data, []);
  await latestCount(moveA.id,"2026-01-02","OPEN",manager,403);
  await call(countBase, "GET", undefined, manager, 403);
  await call(countBase, "PUT", countBody, manager, 403);
  let counted = (await call(countBase, "PUT", countBody, hc)).data;
  eq(counted.dryUnits, 10); eq(counted.wetUnits, 5);
  const countReport = async () => (await call(countBase + "?pointId=" + moveA.id + "&businessDate=2027-04-13&round=H02D1", "GET", undefined, hc)).data;
  eq((await countReport()).counts.length, 1);
  eq((await countReport()).counts[0].businessDate, "2027-04-13");
  eq((await countReport()).counts[0].countedAt, "2027-04-13T19:00:00.000Z");
  await call(countBase, "PUT", { ...countBody, countedAt: "2027-04-14T02:35:00+07:00", version: 1 }, hc, 400);
  await call(countBase, "PUT", { ...countBody, round: "H02D0", version: 1 }, hc, 400);
  await call(countBase, "PUT", { ...countBody, wetMl: 20, version: 1 }, hc, 400);
  await call(countBase, "PUT", { ...countBody, dryPrimary: -1, version: 1 }, hc, 400);
  const countStatuses = await Promise.all([1,2].map(() => fetch(base + countBase, {
    method: "PUT", headers: { "content-type": "application/json", "x-stockflow": "1", cookie: hc },
    body: JSON.stringify({ ...countBody, version: 1, dryPrimary: 0, wetPrimary: 0, wetSecondary: 0 }),
  }).then(r => r.status)));
  eq(countStatuses.sort(), [200,409]);
  eq((await countReport()).counts[0].version, 2);
  eq((await countReport()).counts[0].dryUnits, 0);
  eq((await countReport()).counts[0].wetUnits, 0);
  eq((await countReport()).counts.length, 1);
  const countLiquor = (await call(moveRoot + "/products/new", "POST", { ...productInput, name: "Count liquor", category: "เหล้า", volumeMl: 700 }, hc, 201)).data;
  await call(countBase, "PUT", { ...countBody, productId: countLiquor.id, unitsPerPrimary: 12, dryPrimary: 1, wetPrimary: 0, wetSecondary: 1, wetMl: 350.5 }, hc);
  eq((await countReport()).counts.length, 2);
  eq((await countReport()).counts.find(c => c.productId === countLiquor.id).wetMl, 350.5);
  eq((await countReport()).counts.find(c => c.productId === moveProduct.id).version, 2);
  await call(countBase, "PUT", { ...countBody, round: "OPEN", countedAt: "2027-04-13T17:00:00+07:00" }, hc);
  await call(countBase, "PUT", { ...countBody, round:"H22D0", countedAt:"2027-04-13T22:00:00+07:00",dryPrimary:3,wetPrimary:0,wetSecondary:0 },hc);
  const hourlyCarry = (await report("2027-04-14")).allocations.find(row => row.id === moveA.id);
  eq(hourlyCarry.carryIn[moveProduct.id], 0); // 02:00 next-day explicit zero is later than 22:00.
  eq(hourlyCarry.carryIn[countLiquor.id], 13 + 350.5 / 700);
  eq(hourlyCarry.quantities[moveProduct.id], 70);
  await call(countBase, "PUT", { ...countBody, round: "CLOSE" }, hc);
  eq(net(await report("2027-04-14"), moveA.id), 85); // previous close 15 plus today's 70
  eq(net(await report(), moveA.id), 70); // whole-event flow excludes carry-in
  await call(countBase, "PUT", { ...countBody, productId: countLiquor.id, unitsPerPrimary: 12, round: "CLOSE", dryPrimary: 1, wetPrimary: 0, wetSecondary: 1, wetMl: 350 }, hc);
  const carryRow = (await report("2027-04-14")).allocations.find(row => row.id === moveA.id);
  eq(carryRow.quantities[countLiquor.id], 13.5);
  eq(carryRow.carryIn[countLiquor.id], 13.5);
  const closingUsage = (await call(countBase+"?businessDate=2027-04-13&usage=true","GET",undefined,hc)).data;
  eq(closingUsage.counts.length,2);
  eq(closingUsage.counts.every(c => c.round === "CLOSE"),true);
  eq(closingUsage.counts.find(c => c.productId === moveProduct.id).usageUnits,-15);
  const totalUsage = (await call(countBase+"?usage=total","GET",undefined,hc)).data;
  eq(totalUsage.counts.every(c => c.round === "CLOSE" && c.point.kind === "BAR"),true);
  eq(totalUsage.counts.filter(c => c.productId === moveProduct.id).reduce((sum,c)=>sum+c.usageUnits,0),-15);
  eq(totalUsage.counts.find(c => c.businessDate === "2027-04-12").usageUnits,0);
  await call(countBase+"?usage=total","GET",undefined,manager,403);



  eq((await countReport()).counts.length, 2);
  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "HEAD_BAR", pointIds: [moveA.id] }, manager);
  await call(countBase + "?pointId=" + moveStock.id, "GET", undefined, hc, 403);
  const scopedUsage = (await call(countBase+"?businessDate=2027-04-13&usage=true","GET",undefined,hc)).data;
  eq(scopedUsage.points.map(p => p.id),[moveA.id]);
  eq(scopedUsage.counts.every(c => c.pointId === moveA.id),true);
  const scopedTotal = (await call(countBase+"?usage=total","GET",undefined,hc)).data;
  eq(scopedTotal.points.map(p=>p.id),[moveA.id]);
  eq(scopedTotal.counts.every(c=>c.pointId === moveA.id),true);

  await call(countBase+"?businessDate=2027-04-13&usage=true&pointId="+moveStock.id,"GET",undefined,hc,403);

  await call(countBase, "PUT", { ...countBody, pointId: moveStock.id }, hc, 403);
  await call(countBase, "PUT", { ...countBody, pointId: moveB.id }, hc, 403);
  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "HEAD_STOCK", pointIds: [moveStock.id] }, manager);
  await call(countBase, "PUT", { ...countBody, pointId: moveA.id, version: 2 }, hc, 403);
  await call(countBase, "PUT", { ...countBody, pointId: moveStock.id }, hc);
  await call(countBase, "PUT", { ...countBody, pointId: moveStock.id, round: "CLOSE" }, hc);
  const stockUsageExcluded = (await call(countBase+"?businessDate=2027-04-13&usage=true","GET",undefined,hc)).data;
  eq(stockUsageExcluded.counts,[]);
  const stockPhysicalCounts = (await call(countBase+"?businessDate=2027-04-13&round=CLOSE","GET",undefined,hc)).data;
  eq(stockPhysicalCounts.counts.some(c => c.pointId === moveStock.id),true);

  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "ASSISTANT", pointIds: [] }, manager);
  const deleteCount = (await countReport()).counts.find(c => c.productId === moveProduct.id);
  await call(countBase + "/" + deleteCount.id, "DELETE", {version:2}, manager, 403);
  await call(countBase + "/" + deleteCount.id, "DELETE", {version:1}, hc, 409);
  await call(countBase + "/" + deleteCount.id, "DELETE", {version:2}, hc, 403, false);
  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "HEAD_STOCK", pointIds: [moveStock.id] }, manager);
  await call(countBase + "/" + deleteCount.id, "DELETE", {version:2}, hc, 403);
  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "HEAD_BAR", pointIds: [moveA.id] }, manager);
  await call(countBase + "/" + deleteCount.id, "DELETE", {version:2}, hc);
  eq((await countReport()).counts.length, 1);
  eq((await countReport()).counts[0].productId, countLiquor.id);
  eq((await call(countBase + "?pointId=" + moveA.id + "&businessDate=2027-04-13&round=OPEN", "GET", undefined, hc)).data.counts.length, 1);
  await call(countBase + "/" + deleteCount.id, "DELETE", {version:2}, hc, 404);
  await call(countBase, "PUT", countBody, hc);
  eq((await countReport()).counts.find(c => c.productId === moveProduct.id).version, 1);
  await call(moveRoot + "/members", "PUT", { userId: head.id, role: "ASSISTANT", pointIds: [] }, manager);
  const batchBody = {pointId:moveA.id,businessDate:"2027-04-13",round:"H03D1",countedAt:"2027-04-14T03:00:00+07:00",lines:[
    {productId:moveProduct.id,unitsPerPrimary:1,version:0,dryPrimary:5},
    {productId:countLiquor.id,unitsPerPrimary:12,version:0,dryPrimary:2,wetSecondary:1,wetMl:350},
  ]};
  await call(countBase + "/batch", "PUT", batchBody, manager, 403);
  await call(countBase + "/batch", "PUT", {...batchBody,lines:[batchBody.lines[0],batchBody.lines[0]]}, hc, 400);
  eq((await call(countBase + "/batch", "PUT", batchBody, hc)).data.saved, 2);
  const batchReport = async () => (await call(countBase + "?pointId=" + moveA.id + "&businessDate=2027-04-13&round=H03D1", "GET", undefined, hc)).data.counts;
  eq((await batchReport()).length, 2);
  await call(countBase + "/batch", "PUT", {...batchBody,lines:[{...batchBody.lines[0],version:1,dryPrimary:99},batchBody.lines[1]]}, hc, 409);
  eq((await batchReport()).find(c => c.productId === moveProduct.id).dryUnits, 5);
  eq((await batchReport()).find(c => c.productId === moveProduct.id).version, 1);
  await call(countBase + "/batch", "PUT", {...batchBody,lines:[{...batchBody.lines[0],version:1,dryPrimary:0}]}, hc);
  eq((await batchReport()).find(c => c.productId === moveProduct.id).dryUnits, 0);
  eq((await batchReport()).find(c => c.productId === countLiquor.id).wetMl, 350);
  // Whole-round cancellation is atomic and uses the same scope as counting.
  const beforeCancel = await batchReport();
  const cancelPayload = {pointId:moveA.id,businessDate:"2027-04-13",round:"H03",
    counts:beforeCancel.map(c=>({id:c.id,version:c.version}))};
  await call(countBase+"/round","DELETE",cancelPayload,manager,403);
  await call(countBase+"/round","DELETE",cancelPayload,hc,403,false);
  await call(countBase+"/round","DELETE",{...cancelPayload,counts:cancelPayload.counts.slice(0,1)},hc,409);
  await call(countBase+"/round","DELETE",{...cancelPayload,counts:cancelPayload.counts.map(c=>({...c,version:c.version+1}))},hc,409);
  eq((await batchReport()).length,2);
  await call(moveRoot+"/members","PUT",{userId:head.id,role:"HEAD_BAR",pointIds:[moveB.id]},manager);
  await call(countBase+"/round","DELETE",cancelPayload,hc,403);
  await call(moveRoot+"/members","PUT",{userId:head.id,role:"HEAD_BAR",pointIds:[moveA.id]},manager);
  eq((await call(countBase+"/round","DELETE",cancelPayload,hc)).data.removed,2);
  eq((await batchReport()).length,0);
  eq((await countReport()).counts.length,2); // Different round is untouched.
  await call(countBase+"/round","DELETE",cancelPayload,hc,409);
  await call(countBase+"/batch","PUT",batchBody,hc); // Fresh reporting starts at version zero.
  eq((await batchReport()).length,2);
  await call(moveRoot+"/members","PUT",{userId:head.id,role:"ASSISTANT",pointIds:[]},manager);
  const stockB = (await call(moveRoot + "/points", "POST", {name:"Stock B",kind:"STOCK"},manager,201)).data;
  const assignBar = (bar, primaryStockId, status = 200) => call(moveRoot + "/points/" + bar.id, "PUT",
    {name:bar.name,kind:"BAR",primaryStockId},manager,status);
  await assignBar(moveB, stock.id, 400);
  await assignBar(moveB, moveA.id, 400);
  await assignBar(moveA, moveStock.id);
  await assignBar(moveB, stockB.id);
  const assignStockHead = pointId => call(moveRoot + "/members", "PUT", {userId:head.id,role:"HEAD_STOCK",pointIds:[pointId]},manager);
  await call(moveRoot+"/members","PUT",{userId:head.id,role:"HEAD_BAR",pointIds:[moveA.id,moveB.id]},manager);
  await call(moveBase,"POST",headBarTransfer(moveB.id),hc,403); // Even when assigned both bars, different Stocks cannot transfer.
  await assignStockHead(moveStock.id);
  const crossGroup = await makeMove(moveStock.id,moveB.id,4);
  const confirmCross = status => call(moveBase + "/" + crossGroup.id + "/confirm","POST",{version:1},hc,status);
  eq((await report()).history.some(m => m.id === crossGroup.id), true);
  eq((await report("2027-04-14")).history.some(m => m.id === barTransfer.id), true);
  // Card badge and confirmation inbox must agree for senders and receivers.
  const pendingOnCard = async cookie => (await call("/events","GET",undefined,cookie)).data
    .find(event => moveRoot === "/events/" + event.id).pendingReceipts;
  const pendingInWorkspace = async () => (await report()).history.filter(m => m.canConfirm && m.lines.length > 0).length;
  eq(await pendingOnCard(manager), 0);
  eq(await pendingOnCard(hc), await pendingInWorkspace());
  await confirmCross(403);
  await call(countBase,"PUT",{...countBody,pointId:moveB.id,round:"H04D1",countedAt:"2027-04-14T04:00:00+07:00"},hc,403);
  await assignStockHead(stockB.id);
  eq((await report()).history.find(m => m.id === crossGroup.id).canConfirm,true);
  const groupView = await report();
  eq(groupView.history.every(m => [stockB.id, moveB.id].includes(m.sourceId) || [stockB.id,moveB.id].includes(m.destinationId)), true);
  eq(groupView.allocations.map(bar => bar.id), [moveB.id]);
  eq(groupView.stockBalances.map(stock => stock.id), [stockB.id]);
  eq(net(groupView, moveB.id), 510);
  const incomingOnCard = await pendingOnCard(hc);
  eq(incomingOnCard, await pendingInWorkspace());
  await confirmCross(201);
  eq(await pendingOnCard(hc), incomingOnCard - 1);
  eq(net(await report(), moveB.id), 514);
  const recipientDay = await report("2027-04-13");
  eq(recipientDay.allocations.map(bar => bar.id), [moveB.id]);
  eq(net(recipientDay, moveB.id), 304);
  await assignStockHead(moveStock.id);
  const senderView = await report();
  eq(senderView.allocations.map(bar => bar.id), [moveA.id]);
  eq(net(senderView, moveA.id), 70);
  eq(stockNet(senderView), 511);
  await assignStockHead(stockB.id);
  await call(countBase,"PUT",{...countBody,pointId:moveB.id,round:"H04D1",countedAt:"2027-04-14T04:00:00+07:00"},hc);
  const allPointCounts = async () => (await call(countBase + "?businessDate=2027-04-13&round=H04D1", "GET", undefined, hc)).data;
  const stockSummary = await allPointCounts();
  eq(stockSummary.points.map(p => p.id).sort(), [stockB.id,moveB.id].sort());
  eq(stockSummary.counts.map(c => c.pointId), [moveB.id]);
  eq(stockSummary.catalogIds.includes(moveProduct.id), true);
  await call(countBase+"?pointId="+moveA.id,"GET",undefined,hc,403);
  eq(groupView.managedPointIds.sort(), [moveB.id,stockB.id].sort());
  eq(groupView.history.find(m => m.id === crossGroup.id).canEdit,false);
  await call(moveBase,"POST",{...movementBody(moveA.id, moveB.id,1),requestId:randomUUID()},hc,403);
  for (const managedPoint of [stockB.id,moveB.id]) {
    await call(countBase,"PUT",{...countBody,pointId:managedPoint,businessDate:"2027-04-20",round:"CLOSE",countedAt:undefined},hc);
    const closing = (await call(countBase+"?pointId="+managedPoint+"&businessDate=2027-04-20&round=CLOSE","GET",undefined,hc)).data.counts;
    eq((await call(countBase+"/round","DELETE",{pointId:managedPoint,businessDate:"2027-04-20",round:"CLOSE",counts:closing.map(c=>({id:c.id,version:c.version}))},hc)).data.removed,1);
    eq((await call(countBase+"?pointId="+managedPoint+"&businessDate=2027-04-20&round=CLOSE","GET",undefined,hc)).data.counts,[]);
    eq((await call(countBase+"?businessDate=2027-04-20&usage=true","GET",undefined,hc)).data.counts,[]);
  }
  const groupTransfer = await makeMove(moveB.id, moveA.id, 1);
  eq((await report()).history.find(m => m.id === groupTransfer.id).canEdit,true);
  await call(moveBase + "/" + groupTransfer.id,"PUT",{...movementBody(moveA.id,moveB.id,2),version:1},hc,403);
  await call(moveBase + "/" + groupTransfer.id,"PUT",{...movementBody(moveB.id,moveA.id,2),version:1},hc);
  await call(moveBase + "/" + groupTransfer.id,"DELETE",{version:2},hc);
  for (const kind of ["ISSUE","DAMAGE","LOSS"]) {
    const entry = await makeMove(moveB.id,null,1,"2027-04-13",kind);
    await call(moveBase + "/" + entry.id,"PUT",{...movementBody(moveB.id,null,2,"2027-04-13",kind),version:1},hc);
    await call(moveBase + "/" + entry.id,"DELETE",{version:2},hc);
  }
  await call(moveRoot + "/points/" + stockB.id,"DELETE",undefined,manager,400);
  await assignBar(moveB, moveStock.id);
  await call(countBase+"?pointId="+moveB.id,"GET",undefined,hc,403);
  await call(moveRoot + "/members","PUT",{userId:head.id,role:"ASSISTANT",pointIds:[]},manager);
  const wholeSummary = await allPointCounts();
  eq(wholeSummary.points.length, 4);
  eq(wholeSummary.counts.map(c => c.pointId), [moveB.id]);
  await call(moveRoot + "/members","PUT",{userId:head.id,role:"HEAD_BAR",pointIds:[moveA.id]},manager);
  const onlyMyBar = await allPointCounts();
  eq(onlyMyBar.points.map(p => p.id), [moveA.id]);
  eq(onlyMyBar.counts, []);
  await call(moveRoot + "/members","PUT",{userId:head.id,role:"ASSISTANT",pointIds:[]},manager);
  await call(moveRoot + "/products/" + countLiquor.id, "DELETE", undefined, hc);
  eq((await countReport()).counts.length, 2);
  eq((await call("/products/" + countLiquor.id + "/impact", "GET", undefined, manager)).data.length, 1);
  await call("/products/" + countLiquor.id, "DELETE", undefined, manager);
  eq((await countReport()).counts.length, 1);
  await call(moveRoot + "/products/" + moveProduct.id, "DELETE", undefined, hc);
  eq(
    (
      await call(
        "/products/" + moveProduct.id + "/impact",
        "GET",
        undefined,
        manager,
      )
    ).data.length,
    1,
  );
  eq(net(await report(), moveA.id), 70);
  await call(moveRoot, "DELETE", undefined, manager);
  eq(
    (await call("/products", "GET", undefined, manager)).data.some(
      (p) => p.id === moveProduct.id,
    ),
    true,
  );
  await call("/products/" + moveProduct.id, "DELETE", undefined, manager);
  // Real receipts: immediate totals, pre-event dates, timezone, permissions and corrections.
  const receivingProduct = (
    await call(`/events/${e1.id}/products/new`, "POST", productInput, hc, 201)
  ).data;
  const receivingBase = `/events/${e1.id}/receipts`;
  const receivingLine = {
    productId: receivingProduct.id,
    primaryQuantity: 10,
    secondaryQuantity: 5,
    unitsPerPrimary: 12,
  };
  const receivingBody = {
    stockPointId: stock.id,
    receivedAt: "2027-04-11T23:59:00+07:00",
    note: "ก่อนงาน รอบแรก",
    lines: [receivingLine],
  };
  const requestId = randomUUID();
  await call(receivingBase, "GET", undefined, manager, 403);
  await call(
    receivingBase,
    "POST",
    { ...receivingBody, requestId },
    manager,
    403,
  );
  await call(
    receivingBase,
    "POST",
    { ...receivingBody, requestId },
    hc,
    403,
    false,
  );
  const r1 = (
    await call(receivingBase, "POST", { ...receivingBody, requestId }, hc, 201)
  ).data;
  const replay = await Promise.all([
    call(receivingBase, "POST", { ...receivingBody, requestId }, hc, 201),
    call(receivingBase, "POST", { ...receivingBody, requestId }, hc, 201),
  ]);
  eq(
    replay.map((r) => r.data.id),
    [r1.id, r1.id],
  );
  await call(
    receivingBase,
    "POST",
    { ...receivingBody, note: "different", requestId },
    hc,
    409,
  );
  let receiptData = (await call(receivingBase, "GET", undefined, hc)).data;
  eq(receiptData.receipts.length, 1);
  eq(receiptData.summary[0].quantity, 125);
  eq(receiptData.receipts[0].receivedDay, "2027-04-11");
  eq(receiptData.receipts[0].createdBy.nickname, head.nickname);
  await call(
    receivingBase,
    "POST",
    { ...receivingBody, requestId: randomUUID(), stockPointId: a.id },
    hc,
    400,
  );
  await call(
    receivingBase,
    "POST",
    { ...receivingBody, requestId: randomUUID(), stockPointId: foreign.id },
    hc,
    400,
  );
  await call(
    receivingBase,
    "POST",
    {
      ...receivingBody,
      requestId: randomUUID(),
      lines: [receivingLine, receivingLine],
    },
    hc,
    400,
  );
  await call(
    receivingBase,
    "POST",
    {
      ...receivingBody,
      requestId: randomUUID(),
      lines: [{ ...receivingLine, primaryQuantity: 0, secondaryQuantity: 0 }],
    },
    hc,
    400,
  );
  await call(
    receivingBase,
    "POST",
    {
      ...receivingBody,
      requestId: randomUUID(),
      lines: [{ ...receivingLine, primaryQuantity: 0.5 }],
    },
    hc,
    400,
  );
  await call(
    receivingBase,
    "POST",
    {
      ...receivingBody,
      requestId: randomUUID(),
      lines: [{ ...receivingLine, primaryQuantity: 2147483647 }],
    },
    hc,
    400,
  );
  await call(
    receivingBase,
    "POST",
    {
      ...receivingBody,
      requestId: randomUUID(),
      lines: [{ ...receivingLine, unitsPerPrimary: 16 }],
    },
    hc,
    409,
  );
  eq((await call(receivingBase, "GET", undefined, hc)).data.receipts.length, 1);
  const secondStock = (
    await call(
      `/events/${e1.id}/points`,
      "POST",
      { name: "Stock 2", kind: "STOCK" },
      manager,
      201,
    )
  ).data;
  const r2 = (
    await call(
      receivingBase,
      "POST",
      {
        ...receivingBody,
        stockPointId: secondStock.id,
        receivedAt: "2027-04-11T17:00:00Z",
        lines: [{ ...receivingLine, primaryQuantity: 2, secondaryQuantity: 0 }],
        requestId: randomUUID(),
      },
      hc,
      201,
    )
  ).data;
  eq(
    (await call(receivingBase, "GET", undefined, hc)).data.summary[0].quantity,
    149,
  );
  eq(
    (await call(receivingBase + "?day=2027-04-11", "GET", undefined, hc)).data
      .summary[0].quantity,
    125,
  );
  eq(
    (await call(receivingBase + "?day=2027-04-12", "GET", undefined, hc)).data
      .summary[0].quantity,
    24,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_STOCK", pointIds: [stock.id] },
    manager,
  );
  eq(
    (await call(receivingBase, "GET", undefined, hc)).data.receipts.map(
      (r) => r.id,
    ),
    [r1.id],
  );
  await call(
    receivingBase + "?stockPointId=" + secondStock.id,
    "GET",
    undefined,
    hc,
    403,
  );
  await call(
    receivingBase + "/" + r2.id,
    "PUT",
    { ...receivingBody, version: 1 },
    hc,
    403,
  );
  await call(receivingBase + "/" + r2.id, "DELETE", { version: 1 }, hc, 403);
  await call(
    receivingBase + "/" + r1.id,
    "PUT",
    { ...receivingBody, stockPointId: secondStock.id, version: 1 },
    hc,
    403,
  );
  await call(
    receivingBase + "/" + r1.id,
    "PUT",
    {
      ...receivingBody,
      receivedAt: "2027-04-12T01:00:00+07:00",
      lines: [{ ...receivingLine, primaryQuantity: 1, secondaryQuantity: 2 }],
      version: 1,
    },
    hc,
  );
  eq(
    (await call(receivingBase, "GET", undefined, hc)).data.summary[0].quantity,
    14,
  );
  eq(
    (await call(receivingBase + "?day=2027-04-11", "GET", undefined, hc)).data
      .receipts.length,
    0,
  );
  await call(
    receivingBase + "/" + r1.id,
    "PUT",
    { ...receivingBody, version: 1 },
    hc,
    409,
  );
  await call(receivingBase + "/" + r1.id, "DELETE", { version: 1 }, hc, 409);
  await call(
    `/events/${e1.id}/points/${stock.id}`,
    "DELETE",
    undefined,
    manager,
    400,
  );
  await call(
    `/events/${e1.id}/points/${stock.id}`,
    "PUT",
    { name: "changed", kind: "BAR" },
    manager,
    400,
  );
  await call(
    `/events/${e2.id}/receipts/${r1.id}`,
    "PUT",
    { ...receivingBody, version: 2 },
    hc,
    403,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_BAR", pointIds: [a.id] },
    manager,
  );
  await call(receivingBase, "GET", undefined, hc, 403);
  await call(
    receivingBase,
    "POST",
    { ...receivingBody, requestId: randomUUID() },
    hc,
    403,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_MANPOWER", pointIds: [] },
    manager,
  );
  eq(
    (await call(receivingBase, "GET", undefined, hc)).data.summary[0].quantity,
    38,
  );
  await call(receivingBase + "/" + r1.id, "DELETE", { version: 2 }, hc);
  eq(
    (await call(receivingBase, "GET", undefined, hc)).data.summary[0].quantity,
    24,
  );
  await call(
    `/events/${e1.id}/products/${receivingProduct.id}`,
    "DELETE",
    undefined,
    hc,
  );
  eq(
    (
      await call(
        `/products/${receivingProduct.id}/impact`,
        "GET",
        undefined,
        manager,
      )
    ).data.length,
    1,
  );
  await call(
    receivingBase + "/" + r2.id,
    "PUT",
    { ...receivingBody, stockPointId: secondStock.id, version: 1 },
    hc,
  );
  eq(
    (await call(receivingBase, "GET", undefined, hc)).data.summary[0].quantity,
    125,
  );
  await call(`/products/${receivingProduct.id}`, "DELETE", undefined, manager);
  eq((await call(receivingBase, "GET", undefined, hc)).data.summary.length, 0);
  await call(receivingBase + "/" + r2.id, "DELETE", { version: 2 }, hc);
  await call(
    `/events/${e1.id}/points/${secondStock.id}`,
    "DELETE",
    undefined,
    manager,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "ASSISTANT", pointIds: [] },
    manager,
  );
  // Event cascade must remove receipts while preserving central products.
  const cascadeEvent = (
    await call(
      "/events",
      "POST",
      {
        name: "Receipt cascade",
        venue: "Test",
        startDate: "2027-04-13",
        endDate: "2027-04-14",
      },
      manager,
      201,
    )
  ).data;
  await call(
    `/events/${cascadeEvent.id}/members`,
    "PUT",
    { userId: head.id, role: "ASSISTANT", pointIds: [] },
    manager,
  );
  const cascadeStock = (
    await call(
      `/events/${cascadeEvent.id}/points`,
      "POST",
      { name: "Stock", kind: "STOCK" },
      manager,
      201,
    )
  ).data;
  const cascadeProduct = (
    await call(
      `/events/${cascadeEvent.id}/products/new`,
      "POST",
      productInput,
      hc,
      201,
    )
  ).data;
  await call(
    `/events/${cascadeEvent.id}/receipts`,
    "POST",
    {
      ...receivingBody,
      stockPointId: cascadeStock.id,
      requestId: randomUUID(),
      lines: [{ ...receivingLine, productId: cascadeProduct.id }],
    },
    hc,
    201,
  );
  await call(`/events/${cascadeEvent.id}`, "DELETE", undefined, manager);
  eq(
    (await call("/products", "GET", undefined, manager)).data.some(
      (p) => p.id === cascadeProduct.id,
    ),
    true,
  );
  await call(`/products/${cascadeProduct.id}`, "DELETE", undefined, manager);
  await call("/products", "GET", undefined, hc, 403);
  await call("/products", "POST", productInput, hc, 403);
  await call(
    "/products",
    "POST",
    { ...productInput, unitsPerPrimary: 0 },
    manager,
    400,
  );
  await call(
    "/products",
    "POST",
    { ...productInput, unitsPerPrimary: 1.5 },
    manager,
    400,
  );
  await call("/products", "POST", { ...productInput, name: " " }, manager, 400);
  await call(
    "/products",
    "POST",
    { ...productInput, category: "อื่น" },
    manager,
    400,
  );
  await call("/products", "POST", { ...productInput, code: 123 }, manager, 400);
  for (const category of ["ไซรัป", "อื่นๆ"]) {
    const central = (
      await call(
        "/products",
        "POST",
        { ...productInput, category },
        manager,
        201,
      )
    ).data;
    eq(central.category, category);
    const local = (
      await call(
        `/events/${e1.id}/products/new`,
        "POST",
        { ...productInput, category },
        hc,
        201,
      )
    ).data;
    eq(local.category, category);
    await call(
      `/products/${central.id}`,
      "PUT",
      { ...productInput, category },
      manager,
    );
    await call(`/products/${central.id}`, "DELETE", undefined, manager);
    await call(`/products/${local.id}`, "DELETE", undefined, manager);
  }
  const control = (
    await call(
      `/events/${e1.id}/points`,
      "POST",
      { name: "Control Center", kind: "CONTROL_CENTER" },
      manager,
      201,
    )
  ).data;
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_BAR", pointIds: [control.id] },
    manager,
    400,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_MANPOWER", pointIds: [] },
    manager,
  );
  const manpowerWorkspace = (
    await call(`/events/${e1.id}/workspace`, "GET", undefined, hc)
  ).data;
  eq(manpowerWorkspace.allPoints, true);
  eq(
    manpowerWorkspace.points.some((p) => p.id === control.id),
    true,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_MANPOWER", pointIds: [control.id] },
    manager,
  );
  const manpowerProduct = (
    await call(`/events/${e1.id}/products/new`, "POST", productInput, hc, 201)
  ).data;
  await call(`/events/${e1.id}/product-catalog`, "GET", undefined, hc);
  await call(
    `/events/${e1.id}/products`,
    "POST",
    { productIds: [manpowerProduct.id] },
    hc,
    201,
  );
  await call(
    `/events/${e1.id}/products/order`,
    "PUT",
    { productIds: [manpowerProduct.id] },
    hc,
  );
  await call(`/products/${manpowerProduct.id}`, "PUT", productInput, hc, 403);
  await call(`/products/${manpowerProduct.id}`, "DELETE", undefined, hc, 403);
  await call(`/events/${e2.id}/products/new`, "POST", productInput, hc, 403);
  await call(
    `/events/${e1.id}/products/${manpowerProduct.id}`,
    "DELETE",
    undefined,
    hc,
  );
  await call(`/products/${manpowerProduct.id}`, "DELETE", undefined, manager);
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "ASSISTANT", pointIds: [] },
    manager,
  );
  await call(
    `/events/${e1.id}/points/${control.id}`,
    "DELETE",
    undefined,
    manager,
  );
  const p1 = (await call("/products", "POST", productInput, manager, 201)).data;
  const p2 = (
    await call(
      `/events/${e1.id}/products/new`,
      "POST",
      { ...productInput, name: "แก้ว", category: "บรรจุภัณฑ์", volumeMl: null },
      hc,
      201,
    )
  ).data;
  eq(p1.code !== p2.code, true);
  await call(`/events/${e2.id}/products/new`, "POST", productInput, hc, 403);
  await call(
    `/events/${e1.id}/products`,
    "POST",
    { productIds: [p1.id] },
    manager,
    403,
  );
  await call(`/events/${e1.id}/products`, "GET", undefined, manager, 403);
  await call(`/products/${p1.id}`, "PUT", productInput, hc, 403);
  await call(`/products/${p1.id}`, "DELETE", undefined, hc, 403);
  await call(
    `/events/${e1.id}/products`,
    "POST",
    { productIds: [p1.id] },
    hc,
    201,
  );
  await Promise.all([
    call(`/events/${e1.id}/products`, "POST", { productIds: [p1.id] }, hc, 201),
    call(`/events/${e1.id}/products`, "POST", { productIds: [p1.id] }, hc, 201),
  ]);
  let ep = (await call(`/events/${e1.id}/products`, "GET", undefined, hc)).data;
  eq(
    ep.map((x) => x.productId),
    [p2.id, p1.id],
  );
  await call(
    `/events/${e1.id}/products/order`,
    "PUT",
    { productIds: [p1.id, p1.id] },
    hc,
    409,
  );
  await call(
    `/events/${e1.id}/products/order`,
    "PUT",
    { productIds: [p1.id] },
    hc,
    409,
  );
  await call(
    `/events/${e1.id}/products/order`,
    "PUT",
    { productIds: [p1.id, p2.id] },
    hc,
  );
  eq(
    (await call(`/events/${e1.id}/products`, "GET", undefined, hc)).data.map(
      (x) => x.productId,
    ),
    [p1.id, p2.id],
  );
  await call(
    `/events/${e2.id}/members`,
    "PUT",
    { userId: head.id, role: "ASSISTANT", pointIds: [] },
    manager,
  );
  await call(
    `/events/${e2.id}/products`,
    "POST",
    { productIds: [p1.id, p2.id] },
    hc,
    201,
  );
  await call(
    `/products/${p1.id}`,
    "PUT",
    { ...productInput, name: "แก้จากกลาง", unitsPerPrimary: 16 },
    manager,
  );
  eq(
    (await call(`/events/${e2.id}/products`, "GET", undefined, hc)).data[0]
      .product.unitsPerPrimary,
    16,
  );
  eq(
    (await call(`/products/${p1.id}/impact`, "GET", undefined, manager)).data
      .length,
    2,
  );
  await call(`/events/${e1.id}/products/${p1.id}`, "DELETE", undefined, hc);
  eq(
    (await call(`/events/${e2.id}/products`, "GET", undefined, hc)).data.length,
    2,
  );
  eq(
    (await call("/products", "GET", undefined, manager)).data.some(
      (x) => x.id === p1.id,
    ),
    true,
  );
  await call(`/products/${p1.id}`, "DELETE", undefined, manager);
  eq(
    (await call(`/events/${e2.id}/products`, "GET", undefined, hc)).data.map(
      (x) => x.productId,
    ),
    [p2.id],
  );
  await call(`/products/${p2.id}`, "DELETE", undefined, manager);
  eq(
    (await call(`/events/${e1.id}/products`, "GET", undefined, hc)).data.length,
    0,
  );

  await call(
    `/events/${e2.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_STOCK", pointIds: [foreign.id] },
    manager,
  );
  eq(
    (await call(`/events/${e2.id}/workspace`, "GET", undefined, hc)).data.role,
    "HEAD_STOCK",
  );
  eq((await call("/events", "GET", undefined, hc)).data.length, 2);
  await call(`/events/${e2.id}/products/new`, "POST", productInput, hc, 403);
  await call(
    `/events/${e2.id}/products/order`,
    "PUT",
    { productIds: [] },
    hc,
    403,
  );

  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: manager2.id, role: "HEAD_BAR", pointIds: [a.id] },
    manager,
  );
  await call(
    `/events/${e1.id}/members`,
    "PUT",
    { userId: head.id, role: "HEAD_BAR", pointIds: [a.id, b.id] },
    manager,
  );
  eq(
    (await call(`/events/${e1.id}/workspace`, "GET", undefined, mc2)).data
      .points.length,
    1,
  );
  await call(
    `/events/${e1.id}/members/${member.id}`,
    "DELETE",
    undefined,
    manager,
  );
  await call(`/events/${e1.id}/workspace`, "GET", undefined, hc, 403);
  await call(
    "/users/" + head.id,
    "PUT",
    { ...u, password: "a b!", nickname: "ใหม่" },
    manager,
  );
  await call("/auth/me", "GET", undefined, hc, 401);
  const newhc = (
    await call(
      "/auth/login",
      "POST",
      { username: u.username, password: "a b!" },
      "",
      201,
    )
  ).cookie;
  await call("/users/" + head.id, "DELETE", undefined, manager);
  await call("/auth/me", "GET", undefined, newhc, 401);
  eq(
    (await call(`/events/${e2.id}/team`, "GET", undefined, manager)).data
      .memberships.length,
    0,
  );
  await call(
    `/events/${e1.id}/points/${stock.id}`,
    "DELETE",
    undefined,
    manager,
  );
  await call("/events/" + e1.id, "DELETE", undefined, manager);
  eq((await call("/users", "GET", undefined, manager)).data.length, 2);
  await call("/users/" + manager2.id, "DELETE", undefined, manager);
  const me = (await call("/auth/me", "GET", undefined, manager)).data;
  await call("/users/" + me.id, "DELETE", undefined, manager, 400);
  await call(
    "/users/" + me.id,
    "PUT",
    { ...me, role: "HEAD", id: undefined },
    manager,
    400,
  );
  await testInventoryRules(call, eq, manager, base);
  await call("/auth/logout", "POST", {}, manager, 201);
  await call("/auth/me", "GET", undefined, manager, 401);
  console.log(
    `PASS ${checks} assertions/HTTP checks: user CRUD, credential minimums, manager boundaries, event memberships, multi-point access, Assistant global event scope, foreign IDs, session revocation.`,
  );
} finally {
  child.kill("SIGTERM");
}
