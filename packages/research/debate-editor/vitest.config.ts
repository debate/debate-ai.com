import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "@debate-ai/editor",
    root: import.meta.dirname,
    environment: "jsdom",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html"],
      reportsDirectory: "./coverage",
      // Assembled upstream Debate Editor + patch + overlay (committed under src/).
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "**/*.d.ts",
        "src/editor/fonts/**",
        // CLI/MCP mirrors — not imported by Debate AI's web embed.
        "src/tools/**",
        "**/test/**",
      ],
    },
  },
});
