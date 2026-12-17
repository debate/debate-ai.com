import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@debate-ai/site-config",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.{test,spec}.{ts,tsx}"],
  },
});
