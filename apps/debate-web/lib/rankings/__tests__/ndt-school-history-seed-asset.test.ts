/**
 * Production builds load the NDT seed JSON from ASSETS
 * (`/_data/ndt-school-history.json`) so the file is not a Worker module.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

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
  return import("../ndt-school-history-seed");
}

describe("NDT school-history seed in production builds", () => {
  beforeEach(() => {
    vi.stubEnv("PROD", true);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    assets = undefined;
  });

  it("reads the seed snapshot from the static assets", async () => {
    const sample = [
      {
        school: "Emory University (GA)",
        years: [2020],
        elims: [],
        championships: [],
        atLargeBids: [],
        copelandWinners: [],
        speakerAwards: [],
        coachingAwards: [],
      },
    ];
    const fetch = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe("/_data/ndt-school-history.json");
      return Response.json(sample);
    });
    assets = { fetch };
    const { ndtSchoolHistorySeedSchools, NDT_SCHOOL_HISTORY_SEED_ASSET_PATH } = await seedModule();
    expect(NDT_SCHOOL_HISTORY_SEED_ASSET_PATH).toBe("/_data/ndt-school-history.json");
    expect(await ndtSchoolHistorySeedSchools()).toEqual(sample);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("refuses to seed from an empty asset payload", async () => {
    assets = { fetch: async () => Response.json([]) };
    const { seedNdtSchoolHistoryFromBundle } = await seedModule();
    const db = { run: vi.fn() };
    await expect(seedNdtSchoolHistoryFromBundle(db as never)).rejects.toThrow(/could not be loaded/);
    expect(db.run).not.toHaveBeenCalled();
  });

  it("surfaces a missing ASSETS binding instead of importing the JSON module", async () => {
    assets = undefined;
    const { ndtSchoolHistorySeedSchools } = await seedModule();
    await expect(ndtSchoolHistorySeedSchools()).rejects.toThrow(/no ASSETS binding/);
  });
});
