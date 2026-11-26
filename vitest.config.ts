import { defineConfig } from "vitest/config";
export default defineConfig({
  esbuild: { jsx: "automatic" },
  define: { __RENDERER_VERSION__: JSON.stringify("test") },
  test: {
    include: ["packages/*/test/**/*.test.{ts,tsx}", "platform/*/test/**/*.test.ts", "services/*/test/**/*.test.{ts,tsx}", "portals/*/test/**/*.test.ts", "scripts/test/**/*.test.ts"],
    passWithNoTests: true,
  },
});
