/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { SynergySlayerMdxPanel } from "../../../src/components/admin/docs/SynergySlayerMdxPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

describe("SynergySlayerMdxPanel", () => {
  it("lists pages and opens one for editing", async () => {
    const { calls } = mockFetch([
      {
        method: "GET",
        match: "slug=critiques%2Findex",
        respond: {
          page: {
            slug: "critiques/index",
            title: "Synergy Slayer",
            description: "Abstract",
            content: "---\ntitle: Synergy Slayer\n---\n\nBody",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        },
      },
      {
        method: "GET",
        match: "/api/admin/synergy-slayer-mdx",
        respond: {
          pages: [
            {
              slug: "critiques/index",
              title: "Synergy Slayer",
              description: "Abstract",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
        },
      },
    ]);

    mount(<SynergySlayerMdxPanel />);
    await flush();

    expect(calls[0]!.url).toBe("/api/admin/synergy-slayer-mdx");
    expect(bodyText()).toContain("Synergy Slayer");

    await clickAsync(button(/Synergy Slayer/i));
    await flush();

    expect(bodyText()).toContain("critiques/index");
    expect(bodyText()).toContain("Body");
  });

  it("seeds from the bundled snapshot", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: "/api/admin/synergy-slayer-mdx", respond: { pages: [] } },
      { method: "POST", match: "/api/admin/synergy-slayer-mdx", respond: { ok: true, upserted: 46 } },
    ]);

    mount(<SynergySlayerMdxPanel />);
    await flush();
    expect(bodyText()).toMatch(/No pages yet/i);

    await clickAsync(button(/Seed from bundle/i));
    await flush();

    expect(bodyText()).toMatch(/Seeded 46 pages/i);
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ action: "seed" });
  });
});
