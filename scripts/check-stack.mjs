import assert from "node:assert/strict";
const base = new URL(process.argv[2] ?? "http://127.0.0.1:5173");
const home = await fetch(base, { signal: AbortSignal.timeout(10000) });
assert.equal(home.status, 200);
assert.match(await home.text(), /<title>StockFlow<\/title>/);
const live = await fetch(new URL("/api/v1/health", base), {
  signal: AbortSignal.timeout(10000),
});
assert.equal(live.status, 200);
assert.deepEqual(await live.json(), { status: "ok", service: "stockflow-api" });
const ready = await fetch(new URL("/api/v1/health/ready", base), {
  signal: AbortSignal.timeout(10000),
});
assert.equal(ready.status, 200);
assert.deepEqual(await ready.json(), {
  status: "ok",
  service: "stockflow-api",
  database: "ok",
});
assert.match(ready.headers.get("cache-control") ?? "", /no-store/);
const missing = await fetch(new URL("/api/v1/not-implemented", base));
assert.equal(missing.status, 404);
console.log(
  `PASS ${base.origin}: frontend HTML → same-origin API proxy → PostgreSQL SELECT 1; missing API route remains 404.`,
);
