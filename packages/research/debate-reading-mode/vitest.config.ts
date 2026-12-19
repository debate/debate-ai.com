import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "@debate-ai/reading-mode",
    root: import.meta.dirname,
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
  },
});
