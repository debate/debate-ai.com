import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@debate-ai/tabroom",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html"],
      reportsDirectory: "./coverage",
      // Vendored Tabroom subset under src/ (synced from debate/debate-tournaments).
      include: ["src/**/*.{ts,tsx,js}"],
      exclude: ["**/*.d.ts", "**/test/**"],
    },
  },
});
