import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    exclude: ["tests/live/**", "tests/e2e/**"],
    setupFiles: ["tests/ui/test-setup.ts"],
  },
});
