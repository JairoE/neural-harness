import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { AppError, type StartupService as StartupContract } from "../shared/contracts";
import type { AppRoots } from "../core/filesystem/roots";
import type { Registry } from "../core/storage/registry";

const label = "local.skillmanager";

export interface StartupPlatform {
  register(path: string): Promise<void>;
  unregister(label: string): Promise<void>;
  isRegistered(label: string): Promise<boolean>;
}

function xml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function plist(executable: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>SkillManagerManaged</key><true/>
<key>ProgramArguments</key><array><string>${xml(executable)}</string><string>--background</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
`;
}

export class StartupService implements StartupContract {
  private path: string;

  constructor(
    private registry: Registry,
    roots: AppRoots,
    private executable: string,
    private platform: StartupPlatform,
  ) {
    this.path = join(roots.home, "Library/LaunchAgents", `${label}.plist`);
  }

  private owned() {
    return (
      existsSync(this.path) &&
      readFileSync(this.path, "utf8").includes(`<string>${label}</string>`) &&
      readFileSync(this.path, "utf8").includes(
        "<key>SkillManagerManaged</key><true/>",
      )
    );
  }

  async getStatus() {
    const settings = this.registry.getSettings();
    if (existsSync(this.path) && !this.owned())
      return {
        enabled: settings?.startupEnabled ?? false,
        registered: false,
        error: "A different login entry uses the Skill Manager path",
      };
    return {
      enabled: settings?.startupEnabled ?? false,
      registered: await this.platform.isRegistered(label),
    };
  }

  async setEnabled(enabled: boolean) {
    const settings = this.registry.getSettings();
    if (!settings) throw new AppError("not_found", "Settings not found");
    if (enabled && !settings.setupCompleted)
      throw new AppError("conflict", "Complete setup before enabling startup");
    if (existsSync(this.path) && !this.owned())
      throw new AppError("conflict", "Login entry is owned by another app");
    if (enabled) {
      mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
      const temporary = `${this.path}.new`;
      writeFileSync(temporary, plist(this.executable), {
        encoding: "utf8",
        mode: 0o600,
      });
      renameSync(temporary, this.path);
      await this.platform.register(this.path);
    } else {
      if (this.owned() || (await this.platform.isRegistered(label)))
        await this.platform.unregister(label);
      if (this.owned()) rmSync(this.path, { force: true });
    }
    this.registry.saveSettings({ ...settings, startupEnabled: enabled });
  }
}
