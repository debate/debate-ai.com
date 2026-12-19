import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "@debate-ai/speech-writer",
    root: import.meta.dirname,
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
  },
});
