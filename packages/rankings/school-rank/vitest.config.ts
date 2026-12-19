import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "school-rank",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts"],
  },
});
