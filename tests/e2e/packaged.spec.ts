import { expect, test } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

async function availablePort() {
  return new Promise<number>((done) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });
}

async function cdp(url: string) {
  const socket = new WebSocket(url);
  await new Promise<void>((done, reject) => { socket.addEventListener("open", () => done()); socket.addEventListener("error", () => reject(new Error("CDP connection failed"))); });
  let id = 0;
  const pending = new Map<number, { resolve(value: unknown): void; reject(reason: Error): void }>();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as {
      id?: number;
      error?: { message?: string };
      result?: { result?: { value?: unknown }; exceptionDetails?: { text?: string; exception?: { description?: string } } };
    };
    if (!message.id) return;
    const request = pending.get(message.id);
    if (!request) return;
    const failure = message.error?.message ?? message.result?.exceptionDetails?.exception?.description ?? message.result?.exceptionDetails?.text;
    if (failure) request.reject(new Error(failure));
    else request.resolve(message.result?.result?.value);
    pending.delete(message.id);
  });
  return {
    evaluate(expression: string) {
      const requestId = ++id;
      const value = new Promise<unknown>((resolve, reject) => pending.set(requestId, { resolve, reject }));
      socket.send(JSON.stringify({ id: requestId, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
      return value;
    },
    close: () => socket.close(),
  };
}

async function launch(executable: string, home: string, missingAgents = false) {
  const port = await availablePort();
  const child = spawn(executable, [`--remote-debugging-port=${port}`], {
    env: { ...process.env, SKILL_MANAGER_FIXTURE_HOME: home, ...(missingAgents ? { SKILL_MANAGER_FIXTURE_AGENT_MODE: "missing" } : {}) },
    stdio: "inherit",
  });
  let target = "";
  await expect.poll(async () => {
    try {
      const items = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json()) as Array<{ type: string; webSocketDebuggerUrl: string }>;
      target = items.find((item) => item.type === "page")?.webSocketDebuggerUrl ?? "";
      return target;
    } catch { return ""; }
  }, { timeout: 30_000 }).not.toBe("");
  return { child, port, page: await cdp(target) };
}

async function stop(child: ChildProcess) {
  if (child.exitCode !== null) return;
  const exited = new Promise<void>((done) => child.once("exit", () => done()));
  child.kill("SIGTERM");
  await exited;
}

test("packaged app persists fixture state and handles missing agents", async () => {
  test.setTimeout(120_000);
  const executable = resolve("out/Skill Manager-darwin-arm64/Skill Manager.app/Contents/MacOS/Skill Manager");
  expect(existsSync(executable)).toBe(true);
  const home = mkdtempSync(join(tmpdir(), "Skill Manager packaged "));
  const first = await launch(executable, home);
  try {
    await expect.poll(() => first.page.evaluate("document.body?.innerText ?? ''")).toContain("Set up Skill Manager");
    await first.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Complete setup')?.click()");
    await expect.poll(() => first.page.evaluate("document.body?.innerText ?? ''")).toContain("My Skills");
    await first.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Discover')?.click()");
    await first.page.evaluate("(()=>{const input=document.querySelector('input[type=search]'); const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; setter.call(input,'fixture'); input.dispatchEvent(new Event('input',{bubbles:true}))})()");
    await first.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Search')?.click()");
    await expect.poll(() => first.page.evaluate("document.body?.innerText ?? ''")).toContain("Fixture repository for the desktop journey");
    await first.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Inspect')?.click()");
    await expect.poll(() => first.page.evaluate("document.body?.innerText ?? ''")).toContain("format-answer");
    await first.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Open')?.click()");
    await first.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Suggest prompt')?.click()");
    await expect.poll(() => first.page.evaluate("document.querySelector('textarea')?.value")).toContain("Show how this skill improves");
    await first.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Run comparison')?.click()");
    await expect.poll(() => first.page.evaluate("document.body?.innerText ?? ''")).toContain("Fixture response using the selected skill.");
    await first.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Install')?.click()");
    await expect.poll(() => existsSync(join(home, ".agents/skills/format-answer"))).toBe(true);
    await first.page.evaluate("window.close()");
    expect(first.child.exitCode).toBeNull();
    await expect.poll(async () => { try { return (await fetch(`http://127.0.0.1:${first.port}/json/version`)).ok; } catch { return false; } }).toBe(true);
  } finally {
    first.page.close();
    await stop(first.child);
  }

  const second = await launch(executable, home, true);
  try {
    await expect.poll(() => second.page.evaluate("document.body?.innerText ?? ''")).toContain("My Skills");
    await second.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Open')?.click()");
    await expect.poll(() => second.page.evaluate("document.body?.innerText ?? ''")).toContain("Run a real agent comparison");
    await second.page.evaluate("(()=>{const input=document.querySelector('textarea'); const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; setter.call(input,'Explain this again'); input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'Explain this again'})); input.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await expect.poll(() => second.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Run comparison')?.disabled")).toBe(false);
    await second.page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Run comparison')?.click()");
    await expect.poll(() => second.page.evaluate("document.body?.innerText ?? ''")).toContain("Codex executable is missing or could not start");
  } finally {
    second.page.close();
    await stop(second.child);
    rmSync(home, { recursive: true, force: true });
  }
});

test("packaged service composition runs both real preview adapters", async () => {
  test.skip(process.env.SKILL_MANAGER_LIVE_TESTS !== "1", "Explicit live opt-in required");
  test.setTimeout(12 * 60_000);
  const executable = resolve("out/Skill Manager-darwin-arm64/Skill Manager.app/Contents/MacOS/Skill Manager");
  const home = mkdtempSync(join(tmpdir(), "Skill Manager live packaged "));
  const port = await availablePort();
  const child = spawn(executable, [`--remote-debugging-port=${port}`], {
    env: { ...process.env, SKILL_MANAGER_FIXTURE_HOME: home, SKILL_MANAGER_FIXTURE_AGENT_MODE: "real" },
    stdio: "inherit",
  });
  let target = "";
  await expect.poll(async () => {
    try {
      const items = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json()) as Array<{ type: string; webSocketDebuggerUrl: string }>;
      target = items.find((item) => item.type === "page")?.webSocketDebuggerUrl ?? "";
      return target;
    } catch { return ""; }
  }, { timeout: 30_000 }).not.toBe("");
  const page = await cdp(target);
  try {
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''")).toContain("Set up Skill Manager");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Complete setup')?.click()");
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''")).toContain("My Skills");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Discover')?.click()");
    await page.evaluate("(()=>{const input=document.querySelector('input[type=search]'); const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; setter.call(input,'fixture'); input.dispatchEvent(new Event('input',{bubbles:true}))})()");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Search')?.click()");
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''")).toContain("Fixture repository for the desktop journey");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Inspect')?.click()");
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''")).toContain("format-answer");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Open')?.click()");
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''")).toContain("Run a real agent comparison");
    await page.evaluate("(()=>{const input=document.querySelector('textarea'); const value='Explain why a queue is useful in two sentences.'; const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; setter.call(input,value); input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:value})); input.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await expect.poll(() => page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Run comparison')?.disabled")).toBe(false);
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Run comparison')?.click()");
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''"), { timeout: 6 * 60_000 }).toContain("gpt-6-astra");
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''")).toContain("COMPLETE");

    await page.evaluate("(()=>{const select=document.querySelector('.preview-controls select'); const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; setter.call(select,'claude-code'); select.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await page.evaluate("(()=>{const input=document.querySelector('input[aria-label=Model]'); const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; setter.call(input,'sonnet'); input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'sonnet'})); input.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await page.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Rerun comparison')?.click()");
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''"), { timeout: 6 * 60_000 }).toContain("claude-sonnet-5");
    await expect.poll(() => page.evaluate("document.body?.innerText ?? ''")).toContain("COMPLETE");
  } finally {
    page.close();
    await stop(child);
    rmSync(home, { recursive: true, force: true });
  }
});
