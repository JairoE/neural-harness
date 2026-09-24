import { expect, test } from "@playwright/test";
import electronPath from "electron";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

async function connect(url: string) {
  const socket = new WebSocket(url);
  await new Promise<void>((done, reject) => { socket.addEventListener("open", () => done()); socket.addEventListener("error", () => reject(new Error("CDP connection failed"))); });
  let id = 0;
  const pending = new Map<number, (value: unknown) => void>();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as { id?: number; result?: { result?: { value?: unknown } } };
    if (message.id) { pending.get(message.id)?.(message.result?.result?.value); pending.delete(message.id); }
  });
  return {
    evaluate(expression: string) {
      const requestId = ++id;
      const result = new Promise<unknown>((done) => pending.set(requestId, done));
      socket.send(JSON.stringify({ id: requestId, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
      return result;
    },
    close() { socket.close(); },
  };
}

test("completes fixture setup and opens the local dashboard", async () => {
  const home = mkdtempSync(join(tmpdir(), "skill-manager-e2e-"));
  expect(existsSync(resolve(".vite/build/main.js"))).toBe(true);
  const port = await new Promise<number>((done) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });
  const processHandle = spawn(electronPath as unknown as string, [
    `--remote-debugging-port=${port}`,
    resolve(".vite/build/main.js"),
  ], { env: { ...process.env, SKILL_MANAGER_FIXTURE_HOME: home }, stdio: "ignore" });
  let targetUrl = "";
  await expect.poll(async () => {
    try {
      const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json()) as Array<{ type: string; webSocketDebuggerUrl: string }>;
      targetUrl = targets.find((item) => item.type === "page")?.webSocketDebuggerUrl ?? "";
      return targetUrl;
    } catch { return ""; }
  }).not.toBe("");
  const page = await connect(targetUrl);
  try {
    await expect.poll(() => page.evaluate("document.body.innerText")).toContain("Set up Skill Manager");
    expect(await page.evaluate("document.body.innerText")).toContain("No global skill installations were found.");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Complete setup')?.click()");
    await expect.poll(() => page.evaluate("document.body.innerText")).toContain("My Skills");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Activity')?.click()");
    await expect.poll(() => page.evaluate("document.body.innerText")).toContain("CHANGES AND ALERTS");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Settings')?.click()");
    await expect.poll(() => page.evaluate("document.body.innerText")).toContain("PREFERENCES");
    expect(existsSync(join(home, "Library/Application Support/Skill Manager/registry.sqlite"))).toBe(true);
  } finally {
    page.close();
    processHandle.kill("SIGTERM");
    rmSync(home, { recursive: true, force: true });
  }
});
