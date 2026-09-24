import type { Activity } from "../shared/contracts";
import type { ActivityNotificationSink } from "../core/activity/service";

export type NotificationRoute =
  | { kind: "skill"; skillKey: string; eventId: string }
  | { kind: "activity"; eventIds: string[] };

export interface NotificationPlatform {
  permission(): "default" | "denied" | "granted";
  show(input: { title: string; body: string; click: () => void }): void;
}

export class NotificationService implements ActivityNotificationSink {
  constructor(
    private platform: NotificationPlatform,
    private navigate: (route: NotificationRoute) => void,
  ) {}

  notify(events: Activity[]) {
    if (this.platform.permission() !== "granted") return;
    const skills = events.filter(
      (event) => event.kind === "new-skill" && event.skillKey,
    );
    if (!skills.length) return;
    if (skills.length === 1) {
      const event = skills[0]!;
      const route: NotificationRoute = {
        kind: "skill",
        skillKey: event.skillKey!,
        eventId: event.id,
      };
      this.platform.show({
        title: "New skill available",
        body: event.message,
        click: () => this.navigate(route),
      });
      return;
    }
    const route: NotificationRoute = {
      kind: "activity",
      eventIds: skills.map((event) => event.id),
    };
    this.platform.show({
      title: `${skills.length} new skills available`,
      body: "Open Activity to review them",
      click: () => this.navigate(route),
    });
  }
}
