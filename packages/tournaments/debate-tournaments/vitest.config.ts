import { defineConfig } from "vite-plus";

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
      // Package adapters; Tabroom vendor coverage lives in `@debate-ai/tabroom`.
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["**/*.d.ts", "**/test/**"],
    },
  },
});
