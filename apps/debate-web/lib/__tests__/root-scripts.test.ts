import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";

/**
 * Root shortcuts must keep pointing at this app's real package name so
 * Cloudflare Workers Builds (and local `bun run build` / `deploy` from the
 * repo root) can boot without `cd apps/debate-web`. When the app was renamed,
 * `bun run build:web` failed with "No package found" before building anything.
 */
const repoRoot = path.resolve(import.meta.dirname, "../../../..");

type PackageJson = { name?: string; scripts?: Record<string, string> };

function readPackageJson(relativePath: string): PackageJson {
  return JSON.parse(readFileSync(path.join(repoRoot, relativePath), "utf8")) as PackageJson;
}

/** The `--filter=` values of a turbo or bun command, without surrounding quotes. */
function scriptFilters(command: string): string[] {
  return [...command.matchAll(/--filter[= ](['"]?)([^\s'"]+)\1/g)].map((match) => match[2]);
}

const rootScripts = readPackageJson("package.json").scripts ?? {};
const webPackageName = readPackageJson("apps/debate-web/package.json").name;
const webScripts = readPackageJson("apps/debate-web/package.json").scripts ?? {};

describe("scriptFilters", () => {
  it("reads plain, quoted and space-separated filters", () => {
    expect(scriptFilters("turbo build --filter=@a/b")).toEqual(["@a/b"]);
    expect(scriptFilters("turbo build --filter='!@a/b' --filter=\"c\"")).toEqual(["!@a/b", "c"]);
    expect(scriptFilters("turbo dev --filter x")).toEqual(["x"]);
    expect(scriptFilters("bun run --filter=@a/b start")).toEqual(["@a/b"]);
  });

  it("returns nothing for a command without filters", () => {
    expect(scriptFilters("turbo typecheck")).toEqual([]);
  });
});

describe("root web shortcuts", () => {
  it("knows the web app's package name", () => {
    expect(webPackageName).toBe("@debate-ai/web");
  });

  it.each(["dev:web", "build:web", "build"])("%s filters turbo to the web app package", (script) => {
    const command = rootScripts[script];
    expect(command, `root package.json has no "${script}" script`).toBeDefined();
    expect(command).toMatch(/^turbo /);
    expect(scriptFilters(command)).toEqual([webPackageName]);
  });

  it.each(["start", "deploy", "deploy:prebuilt", "preview", "deploy:staging", "secrets:upload"] as const)(
    "%s forwards to the web app via bun --filter",
    (script) => {
      expect(webScripts[script], `apps/debate-web has no "${script}" script to mirror`).toBeDefined();
      const command = rootScripts[script];
      expect(command, `root package.json has no "${script}" script`).toBeDefined();
      expect(command).toBe(`bun run --filter=${webPackageName} ${script}`);
    },
  );

  it("uploads Worker secrets through the dual-worker bulk helper", () => {
    // Staging is `d-ebate-app` and prod is `debate-ai-com`; a bare
    // `wrangler secret bulk` would follow wrangler.jsonc and miss staging.
    expect(webScripts["secrets:upload"]).toBe("node lib/cloudflare/upload-secrets.mjs");
  });

  it("keeps deploy:prebuilt on the cf Build Output path (not wrangler)", () => {
    // Workers Builds Deploy command must stay `bun run deploy:prebuilt` (DEB-909).
    expect(webScripts["deploy:prebuilt"]).toBe("node lib/cloudflare/deploy-prebuilt.mjs");
    expect(rootScripts["deploy:prebuilt"]).toBe(`bun run --filter=${webPackageName} deploy:prebuilt`);
  });

  it("keeps the monorepo turbo build as build:all", () => {
    const command = rootScripts["build:all"];
    expect(command, `root package.json has no "build:all" script`).toBeDefined();
    expect(command).toMatch(/^turbo build /);
    expect(scriptFilters(command)).toEqual(["!@debate-ai/help-docs", "!@debate-ai/flow-ebb"]);
  });

  it("keeps turbo as the typecheck runner", () => {
    expect(rootScripts.typecheck).toBe("turbo typecheck");
  });

  it.each(["test", "test:watch", "coverage"] as const)(
    "%s runs through Vite+ against the repo Vitest config",
    (script) => {
      const command = rootScripts[script];
      expect(command, `root package.json has no "${script}" script`).toBeDefined();
      expect(command).toMatch(/^vp test\b/);
      expect(command).toContain("--config apps/debate-web/vitest.config.ts");
    },
  );

  it("keeps Bun as the package manager", () => {
    const root = readPackageJson("package.json") as PackageJson & {
      packageManager?: string;
    };
    expect(root.packageManager).toBe("bun@1.4.5");
  });

  it("pins native-wrapper Vite+ versions instead of workspace catalogs", () => {
    // The wrapper is outside the Bun workspace, so `catalog:` cannot resolve
    // when CI runs `bun install` from apps/debate-native-wrapper.
    const wrapper = JSON.parse(
      readFileSync(path.join(repoRoot, "apps/debate-native-wrapper/package.json"), "utf8"),
    ) as { devDependencies?: Record<string, string> };
    expect(wrapper.devDependencies?.["vite-plus"]).toBe("1.11.1");
    expect(wrapper.devDependencies?.vitest).toBe("5.1.2");
    expect(wrapper.devDependencies?.["@vitest/coverage-v8"]).toBe("5.1.2");
  });
});
