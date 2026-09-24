import { describe, expect, it } from "vitest";
import { LifecycleService } from "../src/main/lifecycle";

describe("background lifecycle", () => {
  it("hides on close, opens from the menu, catches up, and quits explicitly", async () => {
    const calls: string[] = [];
    const service = new LifecycleService({
      window: {
        hide: () => calls.push("hide"),
        show: () => calls.push("show"),
      },
      updates: {
        startup: async () => {
          calls.push("startup");
        },
        wake: async () => {
          calls.push("wake");
        },
        checkNow: async () => {
          calls.push("check");
        },
        stop: () => calls.push("stop"),
      },
      previews: { cancelPending: () => calls.push("cancel") },
      app: { quit: () => calls.push("quit") },
    });
    await service.start();
    service.closeWindow();
    service.open();
    await service.wake();
    await service.checkNow();
    service.quit();
    expect(calls).toEqual([
      "startup",
      "hide",
      "show",
      "wake",
      "check",
      "stop",
      "cancel",
      "quit",
    ]);
    expect(service.isQuitting()).toBe(true);
  });
});
