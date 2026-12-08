import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import net from "node:net";

const listener = net.createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const server = spawn(process.execPath, ["dist/main.js"], {
  cwd: new URL("../apps/api/", import.meta.url),
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
server.stdout.on("data", (data) => {
  logs += data;
});
server.stderr.on("data", (data) => {
  logs += data;
});
try {
  let response;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (server.exitCode !== null) throw new Error(logs);
    try {
      response = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
      break;
    } catch {
      await delay(100);
    }
  }
  assert.ok(response, "API did not start: " + logs);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "stockflow-api",
  });
  const missing = await fetch(
    `http://127.0.0.1:${port}/api/v1/not-implemented`,
  );
  assert.equal(missing.status, 404);
  console.log(
    "PASS: API boots, typed health contract matches, missing endpoint returns 404.",
  );
} finally {
  if (server.exitCode === null) {
    server.kill("SIGTERM");
    await once(server, "exit");
  }
}
