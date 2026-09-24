import type {
  Activity,
  ActivityService as ActivityServiceContract,
} from "../../shared/contracts";
import type { Registry } from "../storage/registry";

export interface ActivityNotificationSink {
  notify(events: Activity[]): void;
}

export class ActivityService implements ActivityServiceContract {
  constructor(
    private registry: Registry,
    private notifications?: ActivityNotificationSink,
  ) {}

  list(cursor?: string) {
    const sorted = this.registry
      .listActivity()
      .sort((a, b) => b.timestamp - a.timestamp || a.id.localeCompare(b.id));
    if (!cursor) return sorted.slice(0, 50);
    const index = sorted.findIndex((event) => event.id === cursor);
    return index < 0 ? [] : sorted.slice(index + 1, index + 51);
  }

  markRead(eventIds: string[]) {
    const selected = new Set(eventIds);
    this.registry.transaction(() => {
      for (const event of this.registry.listActivity())
        if (selected.has(event.id) && event.unread)
          this.registry.updateActivity({ ...event, unread: false });
    });
  }

  publish(event: Activity) {
    this.publishMany([event]);
  }

  publishMany(events: Activity[]) {
    const inserted: Activity[] = [];
    this.registry.transaction(() => {
      for (const event of events)
        if (this.registry.saveActivity(event)) inserted.push(event);
    });
    if (inserted.length) this.notifications?.notify(inserted);
  }
}
