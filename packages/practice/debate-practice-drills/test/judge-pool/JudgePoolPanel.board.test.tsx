/** @vitest-environment jsdom */
/**
 * @fileoverview The Judge Pool board against a mocked API: load states, the
 * judge's own listing, hire requests received and sent, and the organizer's
 * filters, judge cards and hire form.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { JUDGE_POOL_ANCHOR, JudgePoolPanel } from "../../src/judge-pool/ui/JudgePoolPanel";
import type { JudgeHireRequest, JudgePoolEntry, JudgePoolResponse } from "../../src/judge-pool/types";
import { bodyText, button, change, cleanup, click, flush, jsonResponse, mockFetch, mount, submit } from "../helpers/panel-dom";

const POOL_URL = /\/api\/judge-pool$/;
const person = (id: string, name = id, imageUrl: string | null = null) => ({ id, name, imageUrl });
const ME = person("me", "Me Myself");

const LISTING = {
  active: true,
  weekends: ["2026-10-17", "2026-11-21"],
  states: ["CA", "NY"] as ("CA" | "NY")[],
  canTravel: true,
  formats: ["ld" as const],
  philosophy: "Tech over truth.",
};

function entry(id: string, over: Partial<JudgePoolEntry> = {}): JudgePoolEntry {
  return {
    active: true,
    weekends: ["2026-10-17", "2026-11-21"],
    states: ["CA"],
    canTravel: false,
    formats: ["ld"],
    philosophy: "",
    judge: person(id, `Judge ${id}`),
    updatedAt: 1,
    ...over,
  };
}

function hire(id: string, over: Partial<JudgeHireRequest> = {}): JudgeHireRequest {
  return {
    id,
    status: "pending",
    organizer: person("org", "Olivia Organizer"),
    judge: ME,
    tournamentName: "Heart of Texas",
    weekend: "2026-10-17",
    offer: "",
    message: "",
    createdAt: 1,
    updatedAt: 1,
    ...over,
  };
}

function data(over: Partial<JudgePoolResponse> = {}): JudgePoolResponse {
  return { viewer: ME, listing: LISTING, pool: [], hires: [], openings: [], paymentsConnected: false, ...over };
}

type Current = { value: JudgePoolResponse | Response };
function routes(current: Current, extra: Parameters<typeof mockFetch>[0] = []) {
  return mockFetch([...extra, { method: "GET", match: POOL_URL, respond: () => current.value }]);
}
const alertText = () => document.querySelector('[role="alert"]')?.textContent;
const li = (text: string) => [...document.querySelectorAll("li")].find((el) => el.textContent?.includes(text))!;
const sectionOf = (title: string) =>
  [...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === title)!;

describe("JudgePoolPanel board", () => {
  let scrolled: string[];
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
    scrolled = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    window.location.hash = "";
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    window.location.hash = "";
  });

  it("shows loading, then the volunteer form and hire preview when signed out", async () => {
    const { calls } = mockFetch([{ match: POOL_URL, respond: jsonResponse({}, 401) }]);
    mount(<JudgePoolPanel className="x" />);
    expect(bodyText()).toContain("Loading the judge pool…");
    await flush();
    expect(document.querySelector("#judge-pool")).not.toBeNull();
    expect(sectionOf("Volunteer as a judge").textContent).toContain("Get hired to judge tournaments");
    expect(sectionOf("Volunteer as a judge").textContent).toContain("to list yourself as a judge.");
    expect(button("Save judge listing")).toBeTruthy();
    expect(document.querySelector("#judge-philosophy")).not.toBeNull();
    expect(sectionOf("Hire a judge").textContent).toContain("to hire a judge.");
    expect(sectionOf("Hire a judge").textContent).toContain("Payment isn't handled on the site yet");
    expect([...document.querySelectorAll('a[href="/login"]')].map((a) => a.textContent)).toEqual(["Sign in", "Sign in"]);
    expect(bodyText()).not.toContain("to list yourself as a judge or hire one.");

    submit(document.querySelector("form")!);
    await flush();
    expect(document.querySelector("form [role=alert]")?.textContent).toBe("Sign in to volunteer as a judge.");
    expect(calls.every((call) => call.method !== "PUT")).toBe(true);
    expect(document.querySelector("form")).not.toBeNull();
  });

  it("shows a load error with retry, and a generic one for a non-Error", async () => {
    const current: Current = { value: jsonResponse({ error: "Pool exploded." }, 500) as unknown as Response };
    routes(current);
    mount(<JudgePoolPanel />);
    await flush();
    expect(alertText()).toContain("Pool exploded.");
    current.value = data();
    click(button("Try again"));
    await flush();
    expect(alertText()).toBeUndefined();
    expect(bodyText()).toContain("Hire a judge");
    cleanup();

    globalThis.fetch = vi.fn(() => Promise.reject("offline")) as unknown as typeof fetch;
    mount(<JudgePoolPanel />);
    await flush();
    expect(alertText()).toContain("Could not load the judge pool.");
  });

  it("shows a listed judge the tournaments that need them", async () => {
    routes({
      value: data({
        openings: [
          {
            tournId: 7,
            tournamentName: "Golden Gate Invitational",
            eventId: 1,
            eventAbbr: "LD",
            eventName: "Lincoln Douglas",
            start: "2026-10-17T16:00:00.000Z",
            end: "2026-10-18T23:00:00.000Z",
            judgesNeeded: 2,
            remaining: 1,
            paired: true,
            href: "/tournament/7",
          },
        ],
      }),
    });
    mount(<JudgePoolPanel />);
    await flush();
    expect(sectionOf("Tournaments that need you").textContent).toContain("Golden Gate Invitational");
    expect(sectionOf("Tournaments that need you").textContent).toContain("Lincoln Douglas");
    expect(sectionOf("Tournaments that need you").querySelector("a")?.getAttribute("href")).toBe("/tournament/7");
  });

  it("asks a new judge to fill in the listing, saves it, and shows the summary", async () => {
    const current: Current = { value: data({ listing: null }) };
    const { calls } = routes(current, [
      {
        method: "PUT",
        match: "/listing",
        respond: () => {
          current.value = data({ listing: LISTING });
          return LISTING;
        },
      },
    ]);
    mount(<JudgePoolPanel />);
    await flush();
    expect(bodyText()).toContain("Get hired to judge tournaments");
    expect(bodyText()).toContain("No judges are listed yet.");
    expect(button("Save judge listing")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Edit");

    submit(document.querySelector("form")!);
    await flush();
    expect(calls.some((c) => c.method === "PUT")).toBe(true);
    expect(document.querySelector("form")).toBeNull();
    const text = sectionOf("Volunteer as a judge").textContent!;
    expect(text).toContain("Listed for hire");
    expect(text).toContain("Week G · Oct 17–18");
    expect(text).toContain("California, New York");
    expect(text).toContain("Will travel");
    expect(text).toContain("Lincoln-Douglas");
    expect(text).toContain("Tech over truth.");
  });

  it("surfaces a listing save failure inside the form", async () => {
    routes({ value: data({ listing: null }) }, [{ method: "PUT", match: "/listing", status: 400, respond: { error: "Pick the state you're in." } }]);
    mount(<JudgePoolPanel />);
    await flush();
    submit(document.querySelector("form")!);
    await flush();
    expect(document.querySelector("form [role=alert]")?.textContent).toBe("Pick the state you're in.");
  });

  it("summarises an unlisted judge and one whose weekends have passed, and lets them edit then cancel", async () => {
    const current: Current = {
      value: data({ listing: { ...LISTING, active: false, states: [], formats: [], canTravel: false, philosophy: "" } }),
    };
    routes(current);
    mount(<JudgePoolPanel />);
    await flush();
    let text = sectionOf("Volunteer as a judge").textContent!;
    expect(text).toContain("Not listed");
    expect(text).toContain("No state");
    expect(text).toContain("Any format");
    expect(text).not.toContain("Will travel");

    current.value = data({ listing: { ...LISTING, weekends: [] } });
    click(button("Edit"));
    expect(document.querySelector("form")).not.toBeNull();
    click(button("Cancel"));
    expect(document.querySelector("form")).toBeNull();
    cleanup();

    routes({ value: data({ listing: { ...LISTING, weekends: [] } }) });
    mount(<JudgePoolPanel />);
    await flush();
    expect(bodyText()).toContain("Your weekends have passed. Pick new ones to stay listed.");
  });

  it("lists hire requests to judge and sent, with who, offer and message", async () => {
    routes({
      value: data({
        hires: [
          hire("h1", { offer: "$300 + hotel", message: "Five rounds." }),
          hire("h2", { organizer: ME, judge: person("jj", "Jamie Judge"), tournamentName: "Local Cup", status: "accepted" }),
        ],
      }),
    });
    mount(<JudgePoolPanel />);
    await flush();
    const received = li("Olivia Organizer");
    expect(received.textContent).toContain("Week G · Oct 17–18 · from Olivia Organizer");
    expect(received.textContent).toContain("Offer: $300 + hotel");
    expect(received.textContent).toContain("Five rounds.");
    expect(received.textContent).toContain("Waiting");
    expect([...received.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Accept", "Decline"]);
    const sent = li("Jamie Judge");
    expect(sent.textContent).toContain("judge: Jamie Judge");
    expect(sent.textContent).toContain("Local Cup");
    expect(sent.textContent).toContain("Accepted");
    expect([...sent.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Call off"]);
    expect(sent.textContent).not.toContain("Offer:");
    expect([...document.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["To judge1", "You sent1"]);
  });

  it("only shows the groups that have requests", async () => {
    routes({ value: data({ hires: [hire("h1")] }) });
    mount(<JudgePoolPanel />);
    await flush();
    expect([...document.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["To judge1"]);
    cleanup();
    routes({ value: data({ hires: [hire("h2", { organizer: ME, judge: person("j", "J") })] }) });
    mount(<JudgePoolPanel />);
    await flush();
    expect([...document.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["You sent1"]);
    cleanup();
    routes({ value: data() });
    mount(<JudgePoolPanel />);
    await flush();
    expect(bodyText()).not.toContain("Hire requests");
  });

  it("answers a hire request and reloads, or shows why it was refused", async () => {
    const current: Current = { value: data({ hires: [hire("h1")] }) };
    const answers = [
      jsonResponse({ error: "That request has already been answered." }, 409),
      () => {
        current.value = data({ hires: [hire("h1", { status: "accepted" })] });
        return hire("h1", { status: "accepted" });
      },
    ];
    const { calls } = routes(current, [
      {
        method: "PATCH",
        match: "/hires/h1",
        respond: () => {
          const next = answers.shift()!;
          return typeof next === "function" ? next() : next;
        },
      },
    ]);
    mount(<JudgePoolPanel />);
    await flush();
    click(button("Accept"));
    await flush();
    expect(li("Olivia Organizer").querySelector('[role="alert"]')?.textContent).toBe("That request has already been answered.");
    click(button("Accept"));
    await flush();
    expect(calls.filter((c) => c.method === "PATCH").map((c) => c.body)).toEqual([{ action: "accept" }, { action: "accept" }]);
    expect(li("Olivia Organizer").textContent).toContain("Accepted");
    expect(li("Olivia Organizer").querySelector('[role="alert"]')).toBeNull();
  });

  it("falls back to a generic message for a non-Error action failure", async () => {
    routes({ value: data({ hires: [hire("h1")] }) });
    mount(<JudgePoolPanel />);
    await flush();
    globalThis.fetch = vi.fn(() => Promise.reject("offline")) as unknown as typeof fetch;
    click(button("Decline"));
    await flush();
    expect(li("Olivia Organizer").querySelector('[role="alert"]')?.textContent).toBe("Could not update that hire request.");
  });

  it("badges a Shirley hire and shows the host's logo; an unknown tournament has none", async () => {
    routes({
      value: data({
        hires: [
          hire("h1", { tournamentName: "Franklin R. Shirley Classic" }),
          hire("h2", { tournamentName: "Heart of Texas" }),
        ],
      }),
    });
    mount(<JudgePoolPanel />);
    await flush();
    const [shirley, plain] = [...document.querySelectorAll("li")];
    expect(shirley!.querySelector("img")?.getAttribute("alt")).toBe("Franklin R. Shirley Classic");
    expect(shirley!.querySelector("span.uppercase")?.textContent).toBe("Shirley");
    expect(plain!.querySelector("p.font-medium")?.textContent).toBe("Heart of Texas");
    expect(plain!.querySelector("img")).toBeNull();
  });

  it("logos a non-Shirley tournament without a badge", async () => {
    routes({ value: data({ hires: [hire("h1", { tournamentName: "Barkley Forum" })] }) });
    mount(<JudgePoolPanel />);
    await flush();
    const card = document.querySelector("li")!;
    expect(card.querySelector("img")?.getAttribute("alt")).toBe("Barkley Forum");
    expect(card.querySelector("span.uppercase")).toBeNull();
  });

  describe("hiring a judge", () => {
    const pool = [
      entry("ca", { philosophy: "Flow judge.\nSecond line.", judge: person("ca", "Casey CA", "https://img.example/ca.png") }),
      entry("ny", { states: ["NY"], weekends: ["2026-11-21"], formats: ["pf"], canTravel: true, updatedAt: 9 }),
    ];

    it("notes that payment isn't handled and lists each judge's facts", async () => {
      routes({ value: data({ pool }) });
      mount(<JudgePoolPanel />);
      await flush();
      expect(bodyText()).toContain("Payment isn't handled on the site yet");
      const ca = li("Casey CA");
      expect(ca.querySelector("img")?.getAttribute("src")).toBe("https://img.example/ca.png");
      expect(ca.textContent).toContain("California");
      expect(ca.textContent).toContain("Lincoln-Douglas");
      const ny = li("Judge ny");
      expect(ny.querySelector("span[aria-hidden]")?.textContent).toBe("J");
      expect(ny.textContent).toContain("Will travel");
      expect(ny.textContent).not.toContain("Judge philosophy");
      expect([...document.querySelectorAll("ul.flex-col > li p.truncate")].map((p) => p.textContent)).toEqual(["Judge ny", "Casey CA"]);
    });

    it("filters by weekend, format and state, with locals before travellers", async () => {
      routes({ value: data({ pool }) });
      mount(<JudgePoolPanel />);
      await flush();
      const select = (label: string) => document.querySelector(`select[aria-label="${label}"]`)!;
      expect([...select("Weekend").querySelectorAll("option")][1]!.textContent).toContain("Week G · Oct 17–18 · Heart of Texas");
      expect([...select("Weekend").querySelectorAll("option")].some((o) => o.textContent === "Any weekend")).toBe(true);

      change(select("Weekend"), "2026-10-17");
      expect(bodyText()).toContain("Casey CA");
      expect(bodyText()).not.toContain("Judge ny");
      change(select("Weekend"), "");

      change(select("Format"), "pf");
      expect(bodyText()).not.toContain("Casey CA");
      expect(bodyText()).toContain("Judge ny");
      change(select("Format"), "");

      expect(bodyText()).not.toContain("Judges in");
      change(select("Tournament state"), "CA");
      expect(bodyText()).toContain("Judges in California first, then judges who'll travel.");
      expect([...document.querySelectorAll("ul.flex-col > li p.truncate")].map((p) => p.textContent)).toEqual(["Casey CA", "Judge ny"]);

      change(select("Tournament state"), "TX");
      expect([...document.querySelectorAll("ul.flex-col > li p.truncate")].map((p) => p.textContent)).toEqual(["Judge ny"]);
      change(select("Format"), "ld");
      expect(bodyText()).toContain("No listed judge fits those filters.");
    });

    it("expands and collapses a judge's philosophy", async () => {
      routes({ value: data({ pool }) });
      mount(<JudgePoolPanel />);
      await flush();
      const card = li("Casey CA");
      expect(card.textContent).not.toContain("Second line.");
      click(button("Judge philosophy", card));
      expect(button("Judge philosophy", card).getAttribute("aria-expanded")).toBe("true");
      expect(card.textContent).toContain("Second line.");
      click(button("Judge philosophy", card));
      expect(card.textContent).not.toContain("Second line.");
    });

    it("opens a hire form defaulting to the filtered weekend, and cancels it", async () => {
      routes({ value: data({ pool }) });
      mount(<JudgePoolPanel />);
      await flush();
      const weekendSelect = () => document.querySelector("#hire-ca-weekend") as HTMLSelectElement;
      click(button("Hire", li("Casey CA")));
      expect(weekendSelect().value).toBe("2026-10-17");
      expect([...weekendSelect().options].map((o) => o.value)).toEqual(["2026-10-17", "2026-11-21"]);
      expect([...li("Casey CA").querySelectorAll("button")].some((b) => b.textContent === "Hire")).toBe(false);
      click(button("Cancel", li("Casey CA")));
      expect(document.querySelector("form")).toBeNull();

      change(document.querySelector('select[aria-label="Weekend"]')!, "2026-11-21");
      click(button("Hire", li("Casey CA")));
      expect(weekendSelect().value).toBe("2026-11-21");
    });

    it("falls back to the judge's first weekend when the filtered weekend is not theirs", async () => {
      routes({ value: data({ pool: [entry("ca", { weekends: ["2026-11-21"] })] }) });
      mount(<JudgePoolPanel />);
      await flush();
      change(document.querySelector('select[aria-label="Weekend"]')!, "2026-10-17");
      expect(bodyText()).toContain("No listed judge fits those filters.");
      change(document.querySelector('select[aria-label="Weekend"]')!, "");
      click(button("Hire"));
      expect((document.querySelector("#hire-ca-weekend") as HTMLSelectElement).value).toBe("2026-11-21");
    });

    it("sends the hire request and reloads the board", async () => {
      const current: Current = { value: data({ pool }) };
      const { calls } = routes(current, [
        {
          method: "POST",
          match: "/hires",
          status: 201,
          respond: () => {
            current.value = data({ pool, hires: [hire("new", { organizer: ME, judge: person("ca", "Casey CA"), tournamentName: "Bay Area Invitational" })] });
            return {};
          },
        },
      ]);
      mount(<JudgePoolPanel />);
      await flush();
      click(button("Hire", li("Casey CA")));
      change(document.querySelector("#hire-ca-tournament")!, "Bay Area Invitational");
      change(document.querySelector("#hire-ca-weekend")!, "2026-11-21");
      change(document.querySelector("#hire-ca-offer")!, "$300");
      change(document.querySelector("#hire-ca-message")!, "Five rounds");
      submit(document.querySelector("#hire-ca-tournament")!.closest("form")!);
      await flush();

      expect(calls.find((c) => c.method === "POST")!.body).toEqual({
        judgeId: "ca",
        weekend: "2026-11-21",
        tournamentName: "Bay Area Invitational",
        offer: "$300",
        message: "Five rounds",
      });
      expect(document.querySelector("#hire-ca-tournament")).toBeNull();
      expect(bodyText()).toContain("You sent");
      expect(bodyText()).toContain("judge: Casey CA");
    });

    it("keeps the hire form open with the error when the request is refused, or rejects oddly", async () => {
      routes({ value: data({ pool }) }, [{ method: "POST", match: "/hires", status: 429, respond: { error: "Too many pending hire requests." } }]);
      mount(<JudgePoolPanel />);
      await flush();
      click(button("Hire", li("Casey CA")));
      change(document.querySelector("#hire-ca-tournament")!, "Cup");
      submit(document.querySelector("#hire-ca-tournament")!.closest("form")!);
      await flush();
      const form = document.querySelector("#hire-ca-tournament")!.closest("form")!;
      expect(form.querySelector('[role="alert"]')?.textContent).toBe("Too many pending hire requests.");
      expect((document.querySelector("#hire-ca-tournament") as HTMLInputElement).value).toBe("Cup");
      expect(button("Send hire request", form).disabled).toBe(false);

      globalThis.fetch = vi.fn(() => Promise.reject("offline")) as unknown as typeof fetch;
      submit(form);
      await flush();
      expect(form.querySelector('[role="alert"]')?.textContent).toBe("Could not send your hire request.");
    });
  });

  describe("hash anchor", () => {
    it("scrolls to the panel for #judge-pool", async () => {
      window.location.hash = `#${JUDGE_POOL_ANCHOR}`;
      routes({ value: data() });
      mount(<JudgePoolPanel />);
      await flush();
      expect(scrolled).toEqual(["judge-pool"]);
    });

    it("scrolls to the signed-out preview for #judge-pool", async () => {
      window.location.hash = `#${JUDGE_POOL_ANCHOR}`;
      mockFetch([{ match: POOL_URL, respond: jsonResponse({}, 401) }]);
      mount(<JudgePoolPanel />);
      await flush();
      expect(scrolled).toEqual(["judge-pool"]);
    });

    it("does not scroll for other hashes", async () => {
      window.location.hash = "#elsewhere";
      routes({ value: data() });
      mount(<JudgePoolPanel />);
      await flush();
      expect(scrolled).toEqual([]);
    });
  });

  it("keeps the board and shows a banner when a refresh fails", async () => {
    const current: Current = { value: data({ hires: [hire("h1")] }) };
    routes(current, [{ method: "PATCH", match: "/hires/h1", respond: hire("h1") }]);
    mount(<JudgePoolPanel />);
    await flush();
    current.value = jsonResponse({ error: "Refresh failed." }, 500) as unknown as Response;
    click(button("Decline"));
    await flush();
    expect(bodyText()).toContain("Hire a judge");
    expect(alertText()).toBe("Refresh failed.");
  });
});
