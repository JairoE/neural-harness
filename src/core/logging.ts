import {
  appendFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import type { AppRoots } from "./filesystem/roots";

const credentials = /password|secret|token|api[_-]?key|authorization|cookie/i;
const privateBodies = /prompt|output|response|content/i;

function safeValue(value: unknown, key = ""): unknown {
  if (privateBodies.test(key)) return undefined;
  if (credentials.test(key)) return "[REDACTED]";
  if (typeof value === "string")
    return value
      .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
      .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]+)\b/g, "[REDACTED]");
  if (Array.isArray(value)) return value.map((item) => safeValue(item));
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(value)) {
      const safe = safeValue(child, childKey);
      if (safe !== undefined) result[childKey] = safe;
    }
    return result;
  }
  return value;
}

export class PrivateLogger {
  private path: string;

  constructor(
    roots: AppRoots,
    private maxBytes = 5 * 1024 * 1024,
    private maxFiles = 5,
  ) {
    mkdirSync(roots.logs, { recursive: true, mode: 0o700 });
    this.path = join(roots.logs, "diagnostic.log");
  }

  info(event: string, fields: Record<string, unknown> = {}) {
    const line = `${JSON.stringify({
      timestamp: new Date().toISOString(),
      event,
      fields: safeValue(fields),
    })}\n`;
    if (Buffer.byteLength(line) > this.maxBytes) return;
    const current = existsSync(this.path) ? statSync(this.path).size : 0;
    if (current + Buffer.byteLength(line) > this.maxBytes) this.rotate();
    appendFileSync(this.path, line, { encoding: "utf8", mode: 0o600 });
  }

  private rotate() {
    const last = `${this.path}.${this.maxFiles - 1}`;
    rmSync(last, { force: true });
    for (let index = this.maxFiles - 2; index >= 1; index--) {
      const source = `${this.path}.${index}`;
      if (existsSync(source)) renameSync(source, `${this.path}.${index + 1}`);
    }
    if (existsSync(this.path)) renameSync(this.path, `${this.path}.1`);
  }
}
