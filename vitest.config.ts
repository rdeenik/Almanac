import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.{ts,tsx}", "platform/*/test/**/*.test.ts", "services/*/test/**/*.test.ts", "portals/*/test/**/*.test.ts", "scripts/test/**/*.test.ts"],
    passWithNoTests: true,
  },
});
