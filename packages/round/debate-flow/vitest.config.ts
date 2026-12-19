import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "debate-flow",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
  },
});
