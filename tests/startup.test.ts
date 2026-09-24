import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { StartupService, type StartupPlatform } from "../src/main/startup";
import { Registry } from "../src/core/storage/registry";
import { tempHome } from "./helpers/temp-home";

function fixture(executable?: string) {
  const home = tempHome();
  const registry = new Registry(home.roots);
  registry.saveSettings({
    setupCompleted: true,
    startupEnabled: false,
    notificationsEnabled: true,
    executables: {},
    models: {},
  });
  let registered = false;
  const calls: string[] = [];
  const platform: StartupPlatform = {
    register: async (path) => {
      calls.push(`register:${path}`);
      registered = true;
    },
    unregister: async (label) => {
      calls.push(`unregister:${label}`);
      registered = false;
    },
    isRegistered: async () => registered,
  };
  return {
    ...home,
    registry,
    calls,
    service: new StartupService(
      registry,
      home.roots,
      executable ??
        join(
          home.roots.home,
          "Applications/Skill Manager.app/Contents/MacOS/Skill Manager",
        ),
      platform,
    ),
    close() {
      registry.close();
      home.cleanup();
    },
  };
}

describe("login startup", () => {
  it("writes only the owned RunAtLoad background entry and reports registration", async () => {
    const f = fixture();
    try {
      await f.service.setEnabled(true);
      const path = join(f.roots.home, "Library/LaunchAgents/local.skillmanager.plist");
      const plist = readFileSync(path, "utf8");
      expect(plist).toContain("local.skillmanager");
      expect(plist).toContain("--background");
      expect(plist).toContain("RunAtLoad");
      expect(plist).not.toContain("KeepAlive");
      expect(await f.service.getStatus()).toEqual({ enabled: true, registered: true });
      await f.service.setEnabled(false);
      expect(await f.service.getStatus()).toEqual({ enabled: false, registered: false });
    } finally {
      f.close();
    }
  });

  it("updates an owned entry after the app moves and refuses an unknown entry", async () => {
    const f = fixture("/First/Skill Manager");
    try {
      await f.service.setEnabled(true);
      const moved = new StartupService(
        f.registry,
        f.roots,
        "/Second/Skill Manager",
        {
          register: async () => {},
          unregister: async () => {},
          isRegistered: async () => false,
        },
      );
      await moved.setEnabled(true);
      const path = join(f.roots.home, "Library/LaunchAgents/local.skillmanager.plist");
      expect(readFileSync(path, "utf8")).toContain("/Second/Skill Manager");
      writeFileSync(path, "<plist><string>local.skillmanager</string></plist>");
      await expect(moved.setEnabled(true)).rejects.toMatchObject({ code: "conflict" });
      expect(readFileSync(path, "utf8")).not.toContain("SkillManagerManaged");
    } finally {
      f.close();
    }
  });

  it("does not register before setup is complete", async () => {
    const f = fixture();
    f.registry.saveSettings({
      ...f.registry.getSettings()!,
      setupCompleted: false,
    });
    try {
      await expect(f.service.setEnabled(true)).rejects.toMatchObject({
        code: "conflict",
      });
      expect(f.calls).toEqual([]);
    } finally {
      f.close();
    }
  });
});
