import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "@debate-ai/flow2",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
  },
});
