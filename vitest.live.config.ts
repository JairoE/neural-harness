import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/live/**/*.test.ts"],
    testTimeout: 660000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
});
