import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "debate-flow2",
    root: import.meta.dirname,
    environment: "jsdom",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
  },
});
