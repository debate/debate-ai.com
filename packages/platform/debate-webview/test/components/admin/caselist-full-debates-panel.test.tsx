/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { CaselistFullDebatesPanel } from "../../../src/components/admin/data/CaselistFullDebatesPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, jsonResponse, mount } from "../../helpers/dom";

const LIST = [
  { slug: "hspolicy26", label: "HS Policy 2026-27", dataset: "hscx", pages: 3, rounds: 40 },
  { slug: "hspolicy25", label: "HS Policy 2025-26", dataset: "hscx", pages: 1, rounds: 5 },
];

const DEBATE = {
  id: "1-2",
  tournament: "Glenbrooks",
  round: "1",
  aff: {
    roundId: 1,
    school: "Walter Payton",
    team: "Walter Payton BeRo",
    side: "A",
    opensource: "hspolicy26/a.docx",
    documentId: 10,
    cardCount: 4,
    stored: true,
  },
  neg: {
    roundId: 2,
    school: "Westwood",
    team: "Westwood GoLe",
    side: "N",
    opensource: "hspolicy26/n.docx",
    documentId: 11,
    cardCount: 7,
    stored: true,
  },
  importableDocumentIds: [10, 11],
  pendingFiles: [],
};

type Handler = (body: Record<string, any>) => Response | Promise<Response>;

function install(handler: Handler) {
  const bodies: Record<string, any>[] = [];
  globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    bodies.push(body);
    return handler(body);
  }) as unknown as typeof fetch;
  return bodies;
}

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CaselistFullDebatesPanel", () => {
  it("lists caselists newest first and loads full debates", async () => {
    const bodies = install((body) => {
      if (body.action === "full-debates" && !body.caselist) return jsonResponse({ caselists: LIST });
      if (body.action === "full-debates" && body.caselist === "hspolicy26") {
        return jsonResponse({ caselist: { slug: "hspolicy26", label: LIST[0].label, dataset: "hscx", year: 2026 }, debates: [DEBATE] });
      }
      return jsonResponse({ error: "no" }, 500);
    });
    mount(<CaselistFullDebatesPanel />);
    await flush();
    expect(bodyText()).toContain("HS Policy 2026-27");
    expect(bodyText()).toContain("HS Policy 2025-26");
    await clickAsync(button("Show full debates"));
    await flush();
    expect(bodies.some((body) => body.caselist === "hspolicy26")).toBe(true);
    expect(bodyText()).toContain("Glenbrooks");
    expect(bodyText()).toContain("Import all cards");
  });

  it("imports cards for one debate", async () => {
    const bodies = install((body) => {
      if (body.action === "full-debates" && !body.caselist) return jsonResponse({ caselists: LIST });
      if (body.action === "full-debates" && body.caselist === "hspolicy26") {
        return jsonResponse({ caselist: { slug: "hspolicy26", label: LIST[0].label, dataset: "hscx", year: 2026 }, debates: [DEBATE] });
      }
      if (body.action === "import-cards") {
        return jsonResponse({ importId: "x", documents: [{ documentId: 10, status: "imported", cards: 2 }], imported: 4, skipped: 0 });
      }
      return jsonResponse({ error: "no" }, 500);
    });
    mount(<CaselistFullDebatesPanel />);
    await flush();
    await clickAsync(button("Show full debates"));
    await flush();
    await clickAsync(button("Import cards"));
    await flush();
    expect(bodies.some((body) => body.action === "import-cards" && Array.isArray(body.documentIds))).toBe(true);
    expect(bodyText()).toMatch(/Imported \d+ cards/);
  });

  it("says when there are no synced pages", async () => {
    install(() => jsonResponse({ caselists: [] }));
    mount(<CaselistFullDebatesPanel />);
    await flush();
    expect(bodyText()).toContain("No synced team pages yet");
  });

  it("finds open full debates across every synced caselist", async () => {
    const openDebate = {
      ...DEBATE,
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      aff: { ...DEBATE.aff, documentId: null, stored: false, cardCount: 0 },
      neg: { ...DEBATE.neg, documentId: null, stored: false, cardCount: 0 },
      importableDocumentIds: [],
      pendingFiles: ["hspolicy26/a.docx", "hspolicy26/n.docx"],
    };
    const bodies = install((body) => {
      if (body.action === "full-debates" && body.openAll) {
        return jsonResponse({ debates: [openDebate], scannedCaselists: 2 });
      }
      if (body.action === "full-debates" && !body.caselist) return jsonResponse({ caselists: LIST });
      return jsonResponse({ error: "no" }, 500);
    });
    mount(<CaselistFullDebatesPanel />);
    await flush();
    await clickAsync(button("Find all open full debates"));
    await flush();
    expect(bodies.some((body) => body.openAll === true)).toBe(true);
    expect(bodyText()).toContain("across 2 caselists");
    expect(bodyText()).toContain("Glenbrooks");
    expect(bodyText()).toContain("Store all pending files");
    expect(bodyText()).toContain("HS Policy 2026-27");
  });
});
