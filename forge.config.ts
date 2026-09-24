import type { ForgeConfig } from "@electron-forge/shared-types";
import { MakerZIP } from "@electron-forge/maker-zip";
import { VitePlugin } from "@electron-forge/plugin-vite";

const config: ForgeConfig = {
  packagerConfig: {
    name: "Skill Manager",
    executableName: "Skill Manager",
    appBundleId: "local.skillmanager",
    asar: { unpack: "**/*.node" },
  },
  rebuildConfig: {},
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
