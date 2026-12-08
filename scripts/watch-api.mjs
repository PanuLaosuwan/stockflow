// Poll compiled output because bind-mounted file events are unreliable on Docker Desktop.
import { readdir, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
let child;
let stopped = false;
async function fingerprint() {
  const files = (await readdir("dist", { recursive: true }))
    .filter((f) => /\.(js|json)$/.test(f))
    .sort();
  return (
    await Promise.all(
      files.map(
        async (file) => `${file}:${(await stat("dist/" + file)).mtimeMs}`,
      ),
    )
  ).join("|");
}
async function stop() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
    await exited;
    clearTimeout(timer);
  }
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopped = true;
    void stop();
  });
let previous = await fingerprint();
child = spawn(process.execPath, ["dist/main.js"], { stdio: "inherit" });
while (!stopped) {
  await delay(500);
  const current = await fingerprint();
  if (current === previous) continue;
  await delay(300); // Let the TypeScript compiler finish writing the rest of the output.
  previous = await fingerprint();
  await stop();
  if (!stopped)
    child = spawn(process.execPath, ["dist/main.js"], { stdio: "inherit" });
}
