import { describe, expect, it } from "vitest";
import { ActivityService } from "../src/core/activity/service";
import {
  NotificationService,
  type NotificationPlatform,
} from "../src/main/notifications";
import type { Activity } from "../src/shared/contracts";
import { Registry } from "../src/core/storage/registry";
import { tempHome } from "./helpers/temp-home";

function event(id: string, skillKey: string | null, kind = "new-skill"): Activity {
  return {
    id,
    sourceId: "101",
    skillKey,
    kind,
    changeIdentity: `change:${id}`,
    unread: true,
    timestamp: Number(id.replace(/\D/g, "")) || 1,
    message: `event ${id}`,
  };
}

function fixture(permission: NotificationPermission = "granted") {
  const home = tempHome();
  const registry = new Registry(home.roots);
  registry.saveSource({
    id: "101",
    originalUrl: "https://github.com/octo/skills",
    canonicalUrl: "https://github.com/octo/skills",
    defaultBranch: "main",
    notifyNewSkills: true,
    lastSuccessfulCheck: null,
    lastCommit: null,
    nextCheck: null,
    lastError: null,
  });
  for (const name of ["one", "two"])
    registry.saveSkill({
      key: `101:skills/${name}`,
      sourceId: "101",
      path: `skills/${name}`,
      name,
      description: `${name} fixture`,
      status: "valid",
    });
  const shown: Array<{ title: string; body: string; click: () => void }> = [];
  const routes: unknown[] = [];
  const platform: NotificationPlatform = {
    permission: () => permission,
    show(input) {
      shown.push(input);
    },
  };
  const notifications = new NotificationService(platform, (route) =>
    routes.push(route),
  );
  const activity = new ActivityService(registry, notifications);
  return { ...home, registry, shown, routes, activity, close() {
    registry.close();
    home.cleanup();
  } };
}

describe("activity and notifications", () => {
  it("deduplicates across retries and restart, then marks selected events read", () => {
    const f = fixture();
    try {
      f.activity.publish(event("1", "101:skills/one"));
      f.activity.publish(event("retry", "101:skills/one"));
      const duplicate = { ...event("restart", "101:skills/one"), changeIdentity: "change:1" };
      f.activity.publish(duplicate);
      expect(f.activity.list().map((item) => item.id)).toEqual(["1", "retry"]);
      expect(f.shown).toHaveLength(2);
      f.activity.markRead(["1"]);
      expect(f.activity.list().find((item) => item.id === "1")?.unread).toBe(false);
    } finally {
      f.close();
    }
  });

  it("groups new skills, routes only stored IDs, and suppresses denied or routine notifications", () => {
    const f = fixture();
    try {
      f.activity.publishMany([
        event("1", "101:skills/one"),
        event("2", "101:skills/two"),
      ]);
      expect(f.shown).toHaveLength(1);
      expect(f.shown[0]?.title).toMatch(/2 new skills/i);
      f.shown[0]!.click();
      expect(f.routes).toEqual([
        { kind: "activity", eventIds: ["1", "2"] },
      ]);
      f.activity.publish(event("3", "101:skills/one", "skill-updated"));
      expect(f.shown).toHaveLength(1);
    } finally {
      f.close();
    }

    const denied = fixture("denied");
    try {
      denied.activity.publish(event("4", "101:skills/one"));
      expect(denied.activity.list()).toHaveLength(1);
      expect(denied.shown).toEqual([]);
    } finally {
      denied.close();
    }
  });
});
