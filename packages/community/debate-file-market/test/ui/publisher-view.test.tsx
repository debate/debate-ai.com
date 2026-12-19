/** @vitest-environment jsdom */
/**
 * @fileoverview A research publisher's page: its details and files, the
 * Subscribe button and its wallet checks, and Save a copy once subscribed.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { MarketBoardResponse, PublisherPageResponse } from "../../src";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { PublisherView } from "../../src/ui";
import { bodyText, button, change, cleanup, click, flush, installDomShims, mockFetch, mount } from "../helpers/dom";

beforeAll(installDomShims);
beforeEach(() => {
  window.history.replaceState(null, "", "/research/publishers/westwood-lab");
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const board: MarketBoardResponse = { wallet: { balanceCents: 1250 }, topUps: [], topUpsEnabled: false, listings: [] };

function page(overrides: Partial<PublisherPageResponse> = {}): PublisherPageResponse {
  return {
    publisher: {
      id: "p1",
      slug: "westwood-lab",
      name: "Westwood Lab",
      description: "Space research.",
      researchGroup: "Westwood HS",
      students: ["Ana Ruiz", "Ben Lee"],
      years: "2025–2026",
      website: "",
      priceCents: 500,
      owner: { id: "o1", name: "Coach Kim", image: null },
      subscribers: 2,
      createdAt: "",
    },
    files: [
      {
        documentId: 7,
        title: "Space aff",
        author: "Ana Ruiz",
        researchGroup: "Westwood HS",
        students: ["Ana Ruiz"],
        years: "2025–2026",
        publishedOn: "2026-03-14",
        summary: "",
        quoteCount: 40,
        pageCount: 12,
      },
    ],
    subscription: null,
    isOwner: false,
    wallet: { balanceCents: 1250 },
    ...overrides,
  };
}

describe("PublisherView", () => {
  const editorHref = (id: number) => `#doc-${id}`;

  it("shows the group, its students and its files, locked until subscribed", async () => {
    mockFetch([
      { match: "/publishers/westwood-lab", respond: page() },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    const text = bodyText();
    expect(text).toContain("Westwood Lab");
    expect(text).toContain("Westwood HS · 2025–2026 · run by Coach Kim");
    expect(text).toContain("Ben Lee");
    expect(text).toContain("Space aff");
    expect(text).toContain("Mar 14, 2026");
    expect(text).toContain("Subscribers");
    expect(() => button("Save a copy")).toThrow();
  });

  it("subscribes, then saves a copy into the reader's files", async () => {
    const subscribed = page({ subscription: { expiresAt: "2026-04-13T00:00:00.000Z", active: true }, wallet: { balanceCents: 750 } });
    const { calls } = mockFetch([
      { match: "/publishers/westwood-lab/subscribe", method: "POST", respond: subscribed },
      { match: "/files/7/copy", method: "POST", respond: { documentId: 99 } },
      { match: "/publishers/westwood-lab", respond: page() },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    click(button("Subscribe for $5.00 / month"));
    await flush();
    expect(calls.some((c) => c.url.endsWith("/subscribe"))).toBe(true);
    expect(toast.success).toHaveBeenCalledWith("Subscribed to Westwood Lab.");
    expect(bodyText()).toContain("Subscribed until Apr 13, 2026");
    click(button("Save a copy"));
    await flush();
    expect(window.location.hash).toBe("#doc-99");
  });

  it("disables Subscribe when the wallet is short", async () => {
    mockFetch([
      { match: "/publishers/westwood-lab", respond: page({ wallet: { balanceCents: 100 } }) },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    expect(button("Subscribe for $5.00 / month").disabled).toBe(true);
    expect(bodyText()).toContain("Your wallet has $1.00. Add money to subscribe.");
  });

  it("gives the owner Edit page and Save a copy", async () => {
    mockFetch([
      { match: "/publishers/westwood-lab", respond: page({ isOwner: true }) },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    expect(button("Save a copy")).toBeTruthy();
    click(button("Edit page"));
    await flush();
    expect(document.querySelector('[data-testid="publisher-editor"]')).not.toBeNull();
  });
});

describe("PublisherView: more paths", () => {
  const editorHref = (id: number) => `#doc-${id}`;

  it("shows an official camp's info card for a camp slug, with no publisher fetch", async () => {
    const { calls } = mockFetch([{ match: "/api/follows", respond: { followers: 0, following: false, signedIn: true } }]);
    mount(<PublisherView slug="camp-ddi" editorHref={editorHref} />);
    await flush();
    expect(bodyText()).toContain("Dartmouth Debate Institutes (DDI)");
    expect(calls.some((c) => c.url.includes("/api/market"))).toBe(false);
  });

  it("shows the server's message when the publisher cannot be loaded", async () => {
    mockFetch([{ match: "/publishers/westwood-lab", respond: { error: "Publisher not found" }, status: 404 }]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    expect(bodyText()).toBe("Publisher not found");
  });

  it("offers a free publisher without a wallet card and tells signed-out readers to sign in", async () => {
    const free = page({ wallet: null });
    free.publisher.priceCents = 0;
    free.publisher.website = "https://lab.example";
    mockFetch([
      { match: "/publishers/westwood-lab", respond: free },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    expect(button("Subscribe for free").disabled).toBe(true);
    expect(bodyText()).toContain("Sign in with an account to subscribe.");
    expect(document.querySelector('a[href="https://lab.example"]')!.getAttribute("rel")).toContain("nofollow");
  });

  it("labels a lapsed subscription Renew", async () => {
    mockFetch([
      { match: "/publishers/westwood-lab", respond: page({ subscription: { expiresAt: "2026-01-01T00:00:00.000Z", active: false } }) },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    expect(button("Renew for $5.00 / month").disabled).toBe(false);
  });

  it("toasts the error and reloads when subscribing fails", async () => {
    const { calls } = mockFetch([
      { match: "/subscribe", method: "POST", respond: { error: "Not enough money" }, status: 402 },
      { match: "/publishers/westwood-lab", respond: page() },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    click(button("Subscribe for $5.00 / month"));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Not enough money");
    expect(calls.filter((c) => c.url.endsWith("/publishers/westwood-lab") && c.method === "GET")).toHaveLength(2);
  });

  it("toasts when saving a copy fails and re-enables the button", async () => {
    mockFetch([
      { match: "/files/7/copy", method: "POST", respond: { error: "Subscribers only" }, status: 403 },
      { match: "/publishers/westwood-lab", respond: page({ isOwner: true }) },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    click(button("Save a copy"));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Subscribers only");
    expect(button("Save a copy").disabled).toBe(false);
  });

  it("describes an empty page differently for the owner and a visitor", async () => {
    mockFetch([
      { match: "/publishers/westwood-lab", respond: page({ files: [] }), once: true },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    expect(bodyText()).toContain("No files published yet.");
    expect(bodyText()).toContain("0 files");
    cleanup();
    mockFetch([
      { match: "/publishers/westwood-lab", respond: page({ files: [], isOwner: true }) },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    expect(bodyText()).toContain("Nothing yet. Open one of your files");
  });

  it("edits the page in place: saves trimmed students and the new price, then shows the result", async () => {
    const { calls } = mockFetch([
      {
        match: "/publishers/westwood-lab",
        method: "PUT",
        respond: (call: { body: unknown }) => ({ publisher: { ...page().publisher, ...(call.body as object) } }),
      },
      { match: "/publishers/westwood-lab", respond: page({ isOwner: true }) },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    click(button("Edit page"));
    const inputs = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")];
    const byValue = (value: string) => inputs.find((el) => el.value === value)!;
    change(byValue("Westwood Lab"), "Westwood Research");
    change(byValue("Ana Ruiz\nBen Lee"), "Ana Ruiz, Cy Poe\nCy Poe");
    change(byValue("5.00"), "7.5");
    click(button("Save"));
    await flush();
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toMatchObject({ name: "Westwood Research", priceCents: 750 });
    expect((put.body as { students: string[] }).students).toEqual(["Ana Ruiz", "Cy Poe"]);
    expect(toast.success).toHaveBeenCalledWith("Saved your publisher page.");
    expect(document.querySelector('[data-testid="publisher-editor"]')).toBeNull();
    expect(bodyText()).toContain("Westwood Research");
    expect(bodyText()).toContain("$7.50");
  });

  it("blocks saving an invalid price and Cancel leaves the page unchanged", async () => {
    const { calls } = mockFetch([
      { match: "/publishers/westwood-lab", respond: page({ isOwner: true }) },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    click(button("Edit page"));
    const price = [...document.querySelectorAll<HTMLInputElement>("input")].find((el) => el.value === "5.00")!;
    change(price, "0.10");
    expect(price.getAttribute("aria-invalid")).toBe("true");
    expect(button("Save").disabled).toBe(true);
    click(button("Cancel"));
    expect(document.querySelector('[data-testid="publisher-editor"]')).toBeNull();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("keeps the editor open and shows the message when saving fails", async () => {
    mockFetch([
      { match: "/publishers/westwood-lab", method: "PUT", respond: { error: "Name taken" }, status: 409 },
      { match: "/publishers/westwood-lab", respond: page({ isOwner: true }) },
      { match: "/api/market", respond: board },
    ]);
    mount(<PublisherView slug="westwood-lab" editorHref={editorHref} />);
    await flush();
    click(button("Edit page"));
    click(button("Save"));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Name taken");
    expect(document.querySelector('[data-testid="publisher-editor"]')).not.toBeNull();
  });
});
