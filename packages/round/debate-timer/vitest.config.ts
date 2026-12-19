import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "@debate-ai/timer",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
  },
});
