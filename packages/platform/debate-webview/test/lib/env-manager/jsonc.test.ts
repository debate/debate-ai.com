import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { parseJsonc, readWranglerInfo } from "../../../src/lib/env-manager/jsonc";

const WRANGLER = `{
  // sample
  "name": "d-ebate-app",
  "keep_vars": true,
  "vars": { "ADMIN_EMAIL": "a@b.c", },
}`;

describe("parseJsonc / readWranglerInfo", () => {
  it("reads comments, trailing commas and urls inside strings", () => {
    expect(parseJsonc(`{ /* a */ "u": "https://x.y//z", // c\n "list": [1, 2,], }`)).toEqual({
      u: "https://x.y//z",
      list: [1, 2],
    });
  });

  it("extracts the facts that matter for env vars", () => {
    expect(readWranglerInfo("w.jsonc", WRANGLER)).toEqual({
      path: "w.jsonc",
      name: "d-ebate-app",
      keepVars: true,
      varNames: ["ADMIN_EMAIL"],
    });
    expect(readWranglerInfo("w.jsonc", "{}")).toMatchObject({ keepVars: false, varNames: [], name: null });
  });

  it("parses this repo's real wrangler.jsonc", () => {
    const wranglerPath = resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../../../../../../apps/debate-web/wrangler.jsonc",
    );
    const text = readFileSync(wranglerPath, "utf8");
    // Follows apps/debate-web/wrangler.jsonc. That file's script name is
    // debate-ai-com (6ea976ef6). cloudflare.config.ts still names the
    // Workers Builds project d-ebate-app; this assertion only checks the file.
    expect(readWranglerInfo("wrangler.jsonc", text)).toMatchObject({ name: "debate-ai-com", keepVars: true });
  });
});
