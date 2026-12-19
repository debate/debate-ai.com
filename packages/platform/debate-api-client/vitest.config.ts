import { defineConfig } from "vite-plus"

export default defineConfig({
  test: {
    name: "@debate-ai/api-client",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts"],
  },
})
