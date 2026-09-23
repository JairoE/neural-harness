import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appRoots } from "../../src/core/filesystem/roots";
export function tempHome() {
  const home = mkdtempSync(join(tmpdir(), "skill-manager-test-"));
  return {
    roots: appRoots(home),
    cleanup: () => rmSync(home, { recursive: true, force: true }),
  };
}
