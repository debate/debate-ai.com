/**
 * @fileoverview Production builds load the Synergy Slayer seed JSON from
 * ASSETS (`/_data/synergy-slayer-mdx-seed.json`) so the ~1.5 MiB file is not a
 * Worker module under Cloudflare's upload cap. The snapshot lives under
 * `packages/platform/debate-help-docs/journal-mdx/seed.json`, not in the app tree.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const seedData = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "../../../../../packages/platform/debate-help-docs/journal-mdx/seed.json",
    ),
    "utf8",
  ),
) as { slug: string }[];

let assets: { fetch: (request: Request) => Promise<Response> } | undefined;
vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => ({ env: { ASSETS: assets } }),
  getDBFromContext: async () => {
    throw new Error("no database");
  },
  getCorpusDBFromContext: async () => {
    throw new Error("no database");
  },
}));

async function seedModule() {
  vi.resetModules();
  const seed = await import("../seed");
  seed.resetSynergySlayerSeedCache();
  return seed;
}

describe("synergy-slayer-mdx seed in production builds", () => {
  beforeEach(() => {
    vi.stubEnv("PROD", true);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    assets = undefined;
  });

  it("reads the seed snapshot from the static assets", async () => {
    const fetch = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe("/_data/synergy-slayer-mdx-seed.json");
      return Response.json(seedData);
    });
    assets = { fetch };
    const { synergySlayerSeedPages, SYNERGY_SLAYER_SEED_ASSET_PATH } = await seedModule();
    expect(SYNERGY_SLAYER_SEED_ASSET_PATH).toBe("/_data/synergy-slayer-mdx-seed.json");
    const pages = await synergySlayerSeedPages();
    expect(pages.length).toBe(seedData.length);
    expect(pages[0]?.slug).toBe(seedData[0]?.slug);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("refuses to seed the table from an empty asset payload", async () => {
    assets = { fetch: async () => Response.json([]) };
    const { seedSynergySlayerMdxFromBundle } = await seedModule();
    const db = { batch: vi.fn(), run: vi.fn() };
    await expect(seedSynergySlayerMdxFromBundle(db as never)).rejects.toThrow(/could not be loaded/);
    expect(db.batch).not.toHaveBeenCalled();
  });

  it("surfaces a missing ASSETS binding instead of importing the JSON module", async () => {
    assets = undefined;
    const { synergySlayerSeedPages } = await seedModule();
    await expect(synergySlayerSeedPages()).rejects.toThrow(/no ASSETS binding/);
  });
});
