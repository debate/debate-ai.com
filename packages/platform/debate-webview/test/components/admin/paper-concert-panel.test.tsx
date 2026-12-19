/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { PaperConcertPanel } from "../../../src/components/admin/docs/PaperConcertPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

const API = "/api/admin/paper-concert";

const docs = [
  {
    id: "critical-theory",
    title: "Synergy Slayer of Critical Theory Fields in Debate",
    url: "https://docs.google.com/document/d/1WxTJi2kM9TJYlDCTnDraSyDPaE-RF2-HKEuB8-qqL1M/edit?tab=t.0",
    paperSlug: "critical-theory",
    lastTextHash: null,
    lastWordCount: 0,
    lastCheckedAt: null,
    lastPublishedAt: null,
    lastStatus: "idle",
    lastError: null,
    changed: false,
  },
  {
    id: "critiques",
    title: "Synergy Slayer of Critique Decision-Frames in Debate",
    url: "https://docs.google.com/document/d/1rM93BCKJ0PBZr60liLaSly1vlQSNgvplVS4kdQ_xpnY/edit?pli=1&tab=t.0",
    paperSlug: "critiques",
    lastTextHash: null,
    lastWordCount: 0,
    lastCheckedAt: null,
    lastPublishedAt: null,
    lastStatus: "idle",
    lastError: null,
    changed: false,
  },
];

beforeAll(installDomShims);
afterEach(cleanup);

describe("PaperConcertPanel", () => {
  it("lists the stored Google Doc URLs", async () => {
    mockFetch([{ method: "GET", match: API, respond: { docs } }]);
    mount(<PaperConcertPanel />);
    await flush();
    expect(bodyText()).toContain("Paper concert");
    expect(bodyText()).toContain("Critical Theory Fields");
    expect(bodyText()).toContain("Critique Decision-Frames");
    expect(document.querySelector<HTMLInputElement>("input[aria-label*='Critical Theory']")!.value).toContain(
      "1WxTJi2kM9TJYlDCTnDraSyDPaE-RF2-HKEuB8-qqL1M",
    );
  });

  it("checks for updates and publishes", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: API, respond: { docs } },
      {
        method: "POST",
        match: API,
        respond: {
          docs: docs.map((doc) => ({ ...doc, lastStatus: "updated", changed: true, lastWordCount: 1200 })),
        },
      },
    ]);
    mount(<PaperConcertPanel />);
    await flush();
    await clickAsync(button(/Check for updates/i));
    await flush();
    expect(calls.find((call) => call.method === "POST")!.body).toEqual({ action: "check" });
    expect(bodyText()).toContain("text updated");

    await clickAsync(button(/Publish updates/i));
    await flush();
    expect(calls.filter((call) => call.method === "POST").at(-1)!.body).toEqual({ action: "ingest" });
  });
});
