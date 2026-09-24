import type { DesktopClient } from "../shared/desktop";

declare global {
  interface Window { skillManager: DesktopClient; }
}

export {};
