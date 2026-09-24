import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PrivateLogger } from "../src/core/logging";
import { tempHome } from "./helpers/temp-home";

describe("private diagnostics", () => {
  it("redacts credentials and omits prompt and output bodies", () => {
    const home = tempHome();
    try {
      const logger = new PrivateLogger(home.roots, 1024, 5);
      logger.info("preview-failed", {
        token: "secret-token",
        authorization: "Bearer private",
        nested: { apiKey: "key-value", status: "timeout" },
        prompt: "private prompt body",
        output: "private model output",
      });
      const saved = readFileSync(join(home.roots.logs, "diagnostic.log"), "utf8");
      expect(saved).toContain("preview-failed");
      expect(saved).toContain("timeout");
      expect(saved).not.toMatch(/secret-token|Bearer private|key-value|private prompt|private model/);
    } finally {
      home.cleanup();
    }
  });

  it("rotates at the byte bound and retains at most five files", () => {
    const home = tempHome();
    try {
      const logger = new PrivateLogger(home.roots);
      for (let index = 0; index < 6; index++)
        logger.info("bounded", {
          index,
          detail: "x".repeat(1024 * 1024),
        });
      const files = readdirSync(home.roots.logs).filter((name) =>
        name.startsWith("diagnostic.log"),
      );
      expect(files.length).toBeLessThanOrEqual(5);
      for (const file of files)
        expect(
          readFileSync(join(home.roots.logs, file)).byteLength,
        ).toBeLessThanOrEqual(5 * 1024 * 1024);
    } finally {
      home.cleanup();
    }
  });
});
