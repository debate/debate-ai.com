import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@debate-ai/kuest-prediction-market",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts"],
  },
});
