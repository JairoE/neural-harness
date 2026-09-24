import type { Clock } from "../../shared/contracts";
import type { Registry } from "../storage/registry";
import type { UpdateService } from "./service";

const week = 7 * 24 * 60 * 60 * 1000;

export class UpdateScheduler {
  private stopped = false;

  constructor(
    private registry: Registry,
    private updates: UpdateService,
    private clock: Clock,
  ) {}

  dueSourceIds() {
    const now = this.clock.now();
    return this.registry
      .listSources()
      .filter((source) => {
        const due =
          source.nextCheck ??
          (source.lastSuccessfulCheck === null
            ? now
            : source.lastSuccessfulCheck + week);
        return due <= now;
      })
      .map((source) => source.id)
      .sort();
  }

  async runDue() {
    if (this.stopped) return undefined;
    const ids = this.dueSourceIds();
    return ids.length ? this.updates.check(ids) : undefined;
  }

  startup() {
    return this.runDue();
  }

  wake() {
    return this.runDue();
  }

  checkNow(sourceIds?: string[]) {
    return this.stopped ? Promise.resolve(undefined) : this.updates.check(sourceIds);
  }

  stop() {
    this.stopped = true;
  }
}
