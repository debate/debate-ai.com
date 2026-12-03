import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@debate-ai/tournaments",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html"],
      reportsDirectory: "./coverage",
      // Package adapters plus the vendored Tabroom subset Debate AI imports.
      include: ["src/**/*.{ts,tsx}", "vendor/tabroom-build/**/*.{ts,tsx,js}"],
      exclude: ["**/*.d.ts", "**/test/**"],
    },
  },
});
