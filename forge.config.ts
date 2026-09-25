import type { ForgeConfig } from "@electron-forge/shared-types";
import { MakerZIP } from "@electron-forge/maker-zip";
import { VitePlugin } from "@electron-forge/plugin-vite";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function adHocSign(appPath: string) {
  await exec("/usr/bin/xattr", ["-cr", appPath]);
  const { stdout } = await exec("/usr/bin/find", [appPath, "-type", "d", "(", "-name", "*.app", "-o", "-name", "*.framework", ")"]);
  for (const bundle of stdout.split("\n").filter(Boolean)) {
    try { await exec("/usr/bin/xattr", ["-d", "com.apple.FinderInfo", bundle]); }
    catch { /* Finder metadata was already absent. */ }
  }
  await exec("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", appPath]);
}

async function verifyZip(archivePath: string) {
  const directory = await mkdtemp(join(tmpdir(), "skill-manager-release-"));
  try {
    await exec("/usr/bin/ditto", ["-x", "-k", archivePath, directory]);
    const { stdout } = await exec("/usr/bin/find", [directory, "-maxdepth", "2", "-type", "d", "-name", "*.app"]);
    const appPath = stdout.split("\n").find(Boolean);
    if (!appPath) throw new Error("Packaged archive does not contain an application bundle");
    await exec("/usr/bin/codesign", ["--verify", "--deep", "--strict", appPath]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const config: ForgeConfig = {
  packagerConfig: {
    name: "Skill Manager",
    executableName: "Skill Manager",
    appBundleId: "local.skillmanager",
    asar: { unpack: "**/*.node" },
    ignore: (file) => {
      if (!file) return false;
      return !(
        file.startsWith("/.vite")
        || file === "/package.json"
        || file === "/node_modules"
        || file.startsWith("/node_modules/better-sqlite3")
      );
    },
  },
  rebuildConfig: {},
  hooks: {
    postPackage: async (_forgeConfig, result) => {
      if (result.platform !== "darwin") return;
      for (const outputPath of result.outputPaths) {
        const { stdout } = await exec("/usr/bin/find", [outputPath, "-maxdepth", "1", "-type", "d", "-name", "*.app"]);
        for (const appPath of stdout.split("\n").filter(Boolean)) await adHocSign(appPath);
      }
    },
    postMake: async (_forgeConfig, results) => {
      for (const result of results) {
        for (const artifact of result.artifacts.filter((path) => path.endsWith(".zip"))) await verifyZip(artifact);
      }
      return results;
    },
  },
  makers: [new MakerZIP({}, ["darwin"])],
  plugins: [new VitePlugin({
    concurrent: false,
    build: [
      { entry: "src/main/main.ts", config: "vite.main.config.ts", target: "main" },
      { entry: "src/preload/index.ts", config: "vite.preload.config.ts", target: "preload" },
    ],
    renderer: [{ name: "main_window", config: "vite.renderer.config.ts" }],
  })],
};

export default config;
