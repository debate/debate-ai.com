// @vitest-environment jsdom
/**
 * @fileoverview The "Cited arguments" tab of a team's caselist page: each cite
 * is parsed into a card with a Recut button, and Recut moves through loading,
 * success (cut segments highlighted, filled text plain, copy), the search
 * fallback, partial, not found and error states over a mocked
 * `/api/reference-article`. Also covers `recutCite` and `citeSearchParams`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { parseCaselistCites } from "@debate-ai/card-parser/src/extractors/caselist-cites";
import { ProfileCaselistTeam } from "../src/leaderboard/profile/ProfileCaselistTeam";
import { citeSearchParams, recutCite } from "../src/leaderboard/profile/caselistRecut";
import { click, flush, mount, type Mounted } from "./helpers/mount";

const CITE_URL = "https://um.fi/documents/existential_risk_diplo_report_2017.pdf";

const CITES =
  "## Extinction First\n\nThe ROTB is to combat existential risk. Prefer it:\n\n1\\. Magnitude outweighs\n\n" +
  "Farquhar 17 \\[Sebastian Farquhar, Research scientist at DeepMind's safety team, 2017, Global Priorities Project, " +
  "https://um.fi/documents/existential\\_risk\\_diplo\\_report\\_2017.pdf //Lunde " +
  "There are several reasons why existential risks are much worse than other catastrophes AND " +
  "the loss of all future generations AND which are less severe...";

const FULL_TEXT =
  "<p>There are several reasons why existential risks are much worse than other catastrophes, " +
  "even those that kill billions. Extinction would mean the loss of all future generations, " +
  "who might number in the trillions. Such an event is categorically worse than events which are less severe. " +
  "That is the whole argument and it goes on for a while so the page counts as an article.</p>";

const PAGE = {
  configured: true,
  found: true,
  caselist: { name: "hspf26", displayName: "HS PF 2026-27", event: "pf", level: "hs", year: 2026 },
  school: { name: "FairmontPrep", displayName: "Fairmont Prep" },
  team: { name: "ShLu", displayName: "Fairmont Prep ShLu", debaters: ["Sh", "Lu"] },
  pageUrl: "https://opencaselist.com/hspf26/FairmontPrep/ShLu",
  rounds: [],
  cites: [
    {
      id: 7,
      roundId: 1,
      title: "Extinction First",
      cites: CITES,
      side: "N",
      sideLabel: "Con",
      tournament: "Harvard College Debating Union Season Opener",
      roundLabel: "R5",
      opponent: "Independent Ham BM",
      judge: "Jordan Brown",
      createdAt: null,
    },
  ],
};

type Reply = { ok: boolean; status?: number; body: unknown } | Error;
let reference: (params: URLSearchParams) => Reply | Promise<Reply>;
let referenceCalls: URLSearchParams[];
let view: Mounted;

const json = (reply: Reply) => {
  if (reply instanceof Error) return Promise.reject(reply);
  return Promise.resolve({ ok: reply.ok, status: reply.status ?? (reply.ok ? 200 : 500), json: async () => reply.body });
};

const found = (url: string, html: string, via: "url" | "search" = "url", title = "Existential risk") => ({
  ok: true,
  body: { status: "found", via, url, article: { html, title, wordCount: 50 } },
});
const notFound = (candidates: Array<{ title: string; url: string }> = []) => ({
  ok: true,
  body: { status: "not_found", queries: ["q"], candidates },
});

beforeEach(() => {
  referenceCalls = [];
  reference = () => notFound();
  vi.stubGlobal("fetch", (input: string) => {
    const url = String(input);
    if (url.startsWith("/api/caselist-team")) return json({ ok: true, body: PAGE });
    if (url.startsWith("/api/admin/")) return json({ ok: false, status: 401, body: {} });
    if (url.startsWith("/api/reference-article")) {
      const params = new URL(url, "http://localhost").searchParams;
      referenceCalls.push(params);
      return Promise.resolve(reference(params)).then(json);
    }
    return json({ ok: false, status: 404, body: {} });
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => {}) }, configurable: true });
});

afterEach(async () => {
  await view?.unmount();
  vi.unstubAllGlobals();
});

async function openArgument(): Promise<HTMLElement> {
  view = await mount(<ProfileCaselistTeam dataset="hspf" school="Fairmont Prep" team="ShLu" />);
  await flush();
  const root = view.container;
  const tab = [...root.querySelectorAll('[role="tab"]')].find((el) => el.textContent?.startsWith("Cited arguments"))!;
  await flush(() => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
  });
  const title = [...root.querySelectorAll("button")].find((el) => el.textContent?.includes("Extinction First") && el.hasAttribute("aria-expanded"))!;
  await click(title);
  return root;
}

const recutButton = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[aria-label="Recut Farquhar 17"]')!;

describe("cited argument cards", () => {
  it("renders the parsed cite as a card with tag, cite line and the quote with its elisions", async () => {
    const root = await openArgument();
    expect(root.textContent).toContain("Cited arguments (1)");
    const card = root.querySelector('[data-testid="cite-card"]')!;
    expect(card.textContent).toContain("Magnitude outweighs");
    expect(card.textContent).toContain("Farquhar 17");
    expect(card.textContent).toContain("Sebastian Farquhar, Research scientist at DeepMind's safety team, 2017, Global Priorities Project");
    expect(card.textContent).toContain("//Lunde");
    expect(card.querySelector(`a[href="${CITE_URL}"]`)).not.toBeNull();
    const quote = card.querySelector('[data-testid="stored-quote"]')!;
    expect(quote.textContent).toContain("There are several reasons why existential risks are much worse than other catastrophes");
    expect(quote.textContent).toContain("AND");
    expect(recutButton(root).disabled).toBe(false);
  });

  it("recuts from the cited link: fills the elisions and highlights the cut text", async () => {
    reference = (params) => (params.get("url") === CITE_URL ? found(CITE_URL, FULL_TEXT) : notFound());
    const root = await openArgument();
    await click(recutButton(root));
    await flush();

    expect(referenceCalls).toHaveLength(1);
    expect(referenceCalls[0]!.get("url")).toBe(CITE_URL);
    const panel = root.querySelector('[data-testid="recut-success"]')!;
    expect(panel).not.toBeNull();
    expect(panel.textContent).toContain("Recut");
    expect(panel.textContent).toMatch(/\d+% match/);
    expect(panel.textContent).toContain("From the cited link");
    const text = panel.querySelector('[data-testid="recut-text"]')!;
    expect(text.textContent).toContain("even those that kill billions");
    expect(text.textContent).toContain("who might number in the trillions");
    expect(text.querySelectorAll('mark[data-piece="cut"]')).toHaveLength(3);
    expect(text.querySelectorAll('[data-piece="fill"]')).toHaveLength(2);
    expect(text.querySelector('[data-piece="elision"]')).not.toBeNull();

    const copy = root.querySelector<HTMLButtonElement>('button[aria-label="Copy recut quote for Farquhar 17"]')!;
    await click(copy);
    const written = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0] as string;
    expect(written).toContain("There are several reasons why existential risks are much worse than other catastrophes, even those that kill billions.");
    expect(written).toContain("Such an event is categorically worse than events which are less severe");
    expect(copy.textContent).toContain("Copied");
  });

  it("shows a loading state while the source is being fetched", async () => {
    let release!: (reply: Reply) => void;
    reference = () => new Promise<Reply>((resolve) => (release = resolve));
    const root = await openArgument();
    await click(recutButton(root));
    expect(root.querySelector('[role="status"]')?.textContent).toContain("Reading the cited link");
    expect(recutButton(root).disabled).toBe(true);
    await flush(() => release(found(CITE_URL, FULL_TEXT)));
    await flush();
    expect(root.querySelector('[data-testid="recut-success"]')).not.toBeNull();
    expect(recutButton(root).disabled).toBe(false);
  });

  it("falls back to searching the cite when the link does not contain the quote", async () => {
    const SEARCH_URL = "https://example.org/farquhar-report";
    reference = (params) => {
      if (params.get("url") === CITE_URL) return found(CITE_URL, "<p>" + "Paywall notice, please subscribe to read this article. ".repeat(6) + "</p>");
      if (!params.get("url")) return found(SEARCH_URL, FULL_TEXT, "search", "Farquhar report");
      return notFound();
    };
    const root = await openArgument();
    await click(recutButton(root));
    await flush();

    expect(referenceCalls).toHaveLength(2);
    const search = referenceCalls[1]!;
    expect(search.get("url")).toBeNull();
    expect(search.get("authors")).toBe("Sebastian Farquhar");
    expect(search.get("year")).toBe("2017");
    expect(search.get("publication")).toBe("Global Priorities Project");
    expect(search.get("citation")).toContain("Sebastian Farquhar 2017 There are several reasons why existential risks");
    const panel = root.querySelector('[data-testid="recut-success"]')!;
    expect(panel.textContent).toContain("Found by search");
    expect(panel.querySelector(`a[href="${SEARCH_URL}"]`)).not.toBeNull();
  });

  it("tries the top unconfirmed search hits when the search itself finds nothing", async () => {
    const HIT_A = "https://a.example/one";
    const HIT_B = "https://b.example/two";
    reference = (params) => {
      const url = params.get("url");
      if (url === CITE_URL) return { ok: true, body: { status: "not_found", queries: [], candidates: [], urlFailed: { url: CITE_URL, reason: "HTTP 403" } } };
      if (!url) return notFound([{ title: "One", url: HIT_A }, { title: "Two", url: HIT_B }]);
      if (url === HIT_A) return found(HIT_A, "<p>" + "Something else entirely about gardening and soil. ".repeat(8) + "</p>");
      if (url === HIT_B) return found(HIT_B, FULL_TEXT, "url");
      return notFound();
    };
    const root = await openArgument();
    await click(recutButton(root));
    await flush();
    expect(referenceCalls.map((params) => params.get("url"))).toEqual([CITE_URL, null, HIT_A, HIT_B]);
    const panel = root.querySelector('[data-testid="recut-success"]')!;
    expect(panel.textContent).toContain("Found by search");
    expect(panel.querySelector(`a[href="${HIT_B}"]`)).not.toBeNull();
  });

  it("says so when the quote cannot be located, listing the search hits and never inventing text", async () => {
    reference = (params) => {
      if (!params.get("url")) return notFound([{ title: "Maybe this", url: "https://c.example/x" }]);
      return found(String(params.get("url")), "<p>" + "Unrelated content about something else altogether. ".repeat(8) + "</p>");
    };
    const root = await openArgument();
    await click(recutButton(root));
    await flush();
    const status = root.querySelector('[role="status"]')!;
    expect(status.textContent).toContain("Original text not found");
    expect(status.textContent).toContain("Maybe this");
    expect(root.querySelector('[data-testid="recut-text"]')).toBeNull();
    expect(root.textContent).not.toContain("even those that kill billions");
  });

  it("shows a partial match with the missing segments left as stored", async () => {
    const PARTIAL =
      "<p>There are several reasons why existential risks are much worse than other catastrophes, even those that kill billions. " +
      "Extinction would mean the loss of all future generations, who might number in the trillions. The article then moves on to other topics entirely and stops.</p>";
    reference = () => found(CITE_URL, PARTIAL);
    const root = await openArgument();
    await click(recutButton(root));
    await flush();
    const panel = root.querySelector('[data-testid="recut-partial"]')!;
    expect(panel.textContent).toContain("Partial match");
    expect(panel.querySelector('[data-piece="missing"]')?.textContent).toContain("which are less severe");
  });

  it("shows an error when the article service fails", async () => {
    reference = () => ({ ok: false, status: 502, body: { error: "QwkSearch did not answer" } });
    const root = await openArgument();
    await click(recutButton(root));
    await flush();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("QwkSearch did not answer");
  });

  it("shows an error when the request itself fails", async () => {
    reference = () => new Error("Failed to fetch");
    const root = await openArgument();
    await click(recutButton(root));
    await flush();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("Failed to fetch");
  });
});

describe("recutCite", () => {
  const cite = parseCaselistCites(CITES).cites[0]!;

  const stub = (handler: (params: URLSearchParams) => Reply) =>
    vi.fn(async (input: string | URL | Request) => {
      const params = new URL(String(input), "http://localhost").searchParams;
      return (await json(handler(params))) as unknown as Response;
    }) as unknown as typeof fetch;

  it("goes straight to the search for a cite without a URL", async () => {
    const noUrl = { ...cite, url: undefined };
    const fetchImpl = stub((params) => (params.get("url") ? notFound() : found("https://s.example/a", FULL_TEXT, "search")));
    const outcome = await recutCite(noUrl, { fetchImpl });
    expect(outcome.status).toBe("success");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("reports not_found with the reasons when every source misses", async () => {
    const outcome = await recutCite(cite, { fetchImpl: stub(() => notFound()) });
    expect(outcome).toMatchObject({ status: "not_found", candidates: [] });
    expect((outcome as { reason: string }).reason).toContain("could not be read");
  });

  it("reports an error only when every request failed", async () => {
    const outcome = await recutCite(cite, { fetchImpl: stub(() => ({ ok: false, status: 502, body: { error: "down" } })) });
    expect(outcome).toEqual({ status: "error", error: "down" });
  });

  it("returns not_found for a cite with no quote text", async () => {
    const outcome = await recutCite({ ...cite, quote: { ...cite.quote, segments: [], parts: [] } }, { fetchImpl: stub(() => notFound()) });
    expect(outcome.status).toBe("not_found");
  });

  it("builds the search query from author, year, publication and the quote's first words", () => {
    const params = citeSearchParams(cite);
    expect(params.get("authors")).toBe("Sebastian Farquhar");
    expect(params.get("year")).toBe("2017");
    expect(params.get("publication")).toBe("Global Priorities Project");
    expect(params.get("citation")).toBe("Sebastian Farquhar 2017 There are several reasons why existential risks are much worse than other catastrophes");
  });
});
