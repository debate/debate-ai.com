import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vite-plus/test";

// write-language → @ai-sdk/google-vertex imports DecisionGoogleModel from
// @ai-sdk/google/internal. A root override that pins google below 4.0.141
// makes vinext/Vite fail the Workers build with MISSING_EXPORT.

const appDir = path.resolve(import.meta.dirname, "../..");
const appRequire = createRequire(path.join(appDir, "package.json"));

describe("@ai-sdk/google vs google-vertex export alignment", () => {
  it("exports DecisionGoogleModel from the google version google-vertex resolves", async () => {
    // write-language's "./*" export maps package.json into src/, so resolve
    // from its CJS entry instead of asking for package.json directly.
    const writeLanguageRequire = createRequire(
      appRequire.resolve("write-language"),
    );
    const vertexDir = path.dirname(
      writeLanguageRequire.resolve("@ai-sdk/google-vertex/package.json"),
    );
    const vertexRequire = createRequire(path.join(vertexDir, "package.json"));
    const googlePkgPath = vertexRequire.resolve("@ai-sdk/google/package.json");
    const googleVersion = vertexRequire(googlePkgPath).version as string;
    const internalPath = path.join(
      path.dirname(googlePkgPath),
      "dist/internal/index.js",
    );
    const googleInternal = await import(pathToFileURL(internalPath).href);
    expect(
      googleInternal,
      `@ai-sdk/google@${googleVersion} must export DecisionGoogleModel for google-vertex`,
    ).toHaveProperty("DecisionGoogleModel");
  });
});
