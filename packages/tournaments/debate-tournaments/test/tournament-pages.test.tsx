// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vite-plus/test";
import { DEMO_TOURN_ID } from "../src/host/demo-account";
import { liveRoundState } from "../src/ui/live/demo-live";
import type { PublishedRound, TournamentInvite } from "../src/ui/client";
import { LiveNowList, ResultsPage } from "../src/ui/pages/ResultsPage";
import { RoundsPage } from "../src/ui/pages/RoundsPage";
import { TabroomTournamentPage } from "../src/ui/pages/TabroomTournamentPage";
import { TournamentInvitePage, TournamentInviteSummary } from "../src/ui/pages/TournamentInvitePage";
import { TournamentInviteLinks } from "../src/ui/TournamentInviteDialog";
import { TournamentPricingDialog } from "../src/ui/TournamentPricingDialog";
import { click, clientWith, contextValue, render, settle, text, unmountAll } from "./helpers/dom";

afterEach(unmountAll);

const round = (id: number, name: number, abbr: string, over: Partial<PublishedRound> = {}): PublishedRound => ({
  id,
  type: "prelim",
  name,
  label: null,
  Event: { id: abbr === "VCX" ? 1 : 2, name: abbr === "VCX" ? "Varsity Policy" : "Varsity LD", abbr, type: "debate" },
  ...over,
});

const linkTexts = (el: HTMLElement) => [...el.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);

describe("RoundsPage", () => {
  const ctxFor = (rounds: PublishedRound[]) =>
    contextValue({
      client: clientWith((path) => {
        if (path.endsWith("/rounds")) return rounds;
        if (path.endsWith("/results")) return {};
        return new Response("{}", { status: 404 });
      }),
    });

  it("says so when no pairings are published", async () => {
    const el = await render(<RoundsPage tournId={5} />, ctxFor([]));
    expect(text(el)).toContain("No results or pairings have been published yet.");
  });

  it("groups rounds by event, in name order, linking each to its pairings", async () => {
    const el = await render(
      <RoundsPage tournId={5} />,
      ctxFor([round(3, 2, "VCX"), round(1, 1, "VCX"), round(2, 1, "VLD", { label: "Round Robin" })]),
    );
    const titles = [...el.querySelectorAll("h2, h3, [data-slot=card-title]")].map((t) => t.textContent);
    expect(titles.join("|")).toContain("Varsity LD (VLD)|Varsity Policy (VCX)");
    expect(linkTexts(el)).toEqual([
      ["Round Robin", "/tournament/5/rounds/VLD/1"],
      ["R1", "/tournament/5/rounds/VCX/1"],
      ["R2", "/tournament/5/rounds/VCX/2"],
    ]);
    expect(el.querySelector("[data-elim-bracket]")).toBeNull();
  });

  it("puts elimination rounds in the bracket instead of listing them as prelim pairings", async () => {
    const el = await render(
      <RoundsPage tournId={5} />,
      ctxFor([round(1, 1, "VCX"), round(2, 2, "VCX", { type: "elim", label: "Quarters" }), round(3, 3, "VCX", { type: "elim", label: "Semis" })]),
    );
    expect(linkTexts(el)).toEqual([["R1", "/tournament/5/rounds/VCX/1"]]);
    expect(text(el)).not.toContain("Quarters");
    expect(text(el)).not.toContain("Semis");
  });

  it("shows the live badge on every round of the demo tournament", async () => {
    const el = await render(<RoundsPage tournId={DEMO_TOURN_ID} />, ctxFor([round(1, 1, "VCX")]));
    expect(el.querySelector("[data-live-phase]")).not.toBeNull();
  });
});

describe("ResultsPage", () => {
  const results = {
    "2": { id: 2, name: "Varsity LD", abbr: "VLD", type: "debate", ResultSets: [{ id: 21, tag: "final", label: "Final Places", createdAt: "2026-03-02T10:00:00Z" }] },
    "1": {
      id: 1,
      name: "Varsity Policy",
      abbr: "VCX",
      type: "debate",
      ResultSets: [
        { id: 11, tag: "prelim_seed", label: "Prelim Seeds", createdAt: "2026-03-01T10:00:00Z" },
        { id: 12, tag: "bracket", label: "Bracket", createdAt: null },
      ],
    },
    "3": { id: 3, name: "Empty Event", abbr: "EE", type: "speech", ResultSets: [] },
  };

  const finalsRows = [
    { place: "1", Entry: { id: 1, code: "Gold", name: "Gold One" }, School: { id: 1, code: "G", name: "First High" } },
    { place: "2", Entry: { id: 2, code: "Silver", name: "Silver One" }, School: { id: 2, code: "S", name: "Second High" } },
    { place: "3", Entry: { id: 3, code: "Bronze", name: "Bronze One" }, School: { id: 3, code: "B", name: "Third High" } },
    { place: "4", Entry: { id: 4, code: "Copper", name: "Copper One" }, School: { id: 4, code: "C", name: "Fourth High" } },
    { place: "5", Entry: { id: 5, code: "Tin", name: "Tin One" }, School: { id: 5, code: "T", name: "Fifth High" } },
  ];

  function resultsHandler(path: string) {
    if (path.endsWith("/rounds")) return [];
    if (path.endsWith("/results")) return results;
    if (path.endsWith("/results/21")) return [{ id: 21, label: "Final Places", tag: "final", results: finalsRows }];
    return {};
  }

  it("lists result sets by event, skipping events with none", async () => {
    const el = await render(<ResultsPage tournId={5} />, contextValue({ client: clientWith(resultsHandler) }));
    const headings = [...el.querySelectorAll("[data-slot=card-title], h2, h3")].map((n) => n.textContent);
    expect(headings.join("|")).toContain("Varsity LD (VLD)|Varsity Policy (VCX)");
    expect(text(el)).not.toContain("Empty Event");
    expect(linkTexts(el)).toEqual([
      ["Final PlacesMar 2, 2026", "/tournament/5/results/21"],
      ["Prelim SeedsMar 1, 2026", "/tournament/5/results/11"],
      ["Bracket", "/tournament/5/results/12"],
    ]);
  });

  it("shows top elim places from Final Places on each division card", async () => {
    const el = await render(<ResultsPage tournId={5} />, contextValue({ client: clientWith(resultsHandler) }));
    const places = el.querySelector("[data-top-elim-places]");
    expect(places).not.toBeNull();
    expect(places!.querySelector("[data-final-places]")!.textContent).toBe(
      "1Gold Gold One · First High2Silver Silver One · Second High3Bronze Bronze One · Third High4Copper Copper One · Fourth High",
    );
    expect(text(places)).not.toContain("Tin");
    expect(text(el.querySelector("[data-slot=card-title], h2, h3")!.closest(".overflow-hidden")!)).toContain("Varsity LD");
    // Policy has no Final Places sheet — no top-places block there.
    const cards = [...el.querySelectorAll("[data-slot=card-title], h2, h3")].map((n) => n.closest(".overflow-hidden")!);
    const policy = cards.find((c) => text(c).includes("Varsity Policy (VCX)"))!;
    expect(policy.querySelector("[data-top-elim-places]")).toBeNull();
  });

  it("keeps sheet links when Final Places fails to load", async () => {
    const el = await render(
      <ResultsPage tournId={5} />,
      contextValue({
        client: clientWith((path) => {
          if (path.endsWith("/rounds")) return [];
          if (path.endsWith("/results")) return results;
          if (path.endsWith("/results/21")) return new Response("{}", { status: 500 });
          return {};
        }),
      }),
    );
    expect(el.querySelector("[data-top-elim-places]")).toBeNull();
    expect(linkTexts(el).some(([label, href]) => label?.includes("Final Places") && href === "/tournament/5/results/21")).toBe(true);
  });

  it("says so when nothing has been published", async () => {
    const el = await render(<ResultsPage tournId={5} />, contextFor({ "3": results["3"] }));
    expect(text(el)).toContain("No results or pairings have been published yet.");
  });

  it("lists each division's prelim pairings with its result sheets", async () => {
    const el = await render(
      <ResultsPage tournId={5} />,
      contextValue({
        client: clientWith((path) => {
          if (path.endsWith("/rounds")) return [round(1, 1, "VLD"), round(2, 1, "VCX"), round(3, 2, "VCX", { type: "elim", label: "Final" })];
          return resultsHandler(path);
        }),
      }),
    );
    const ld = [...el.querySelectorAll("[data-slot=card-title]")].find((n) => n.textContent?.includes("Varsity LD"))!.closest("[data-slot=card]")!;
    expect([...ld.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/tournament/5/results/21", "/tournament/5/rounds/VLD/1"]);
    expect(text(ld)).toContain("Final Places");
    expect(text(ld)).toContain("R1");
  });

  it("sorts the preferred debate format first and highlights those divisions", async () => {
    localStorage.setItem("settings", JSON.stringify({ debateStyle: 1 }));
    const el = await render(<ResultsPage tournId={5} />, contextValue({ client: clientWith(resultsHandler) }));
    const titles = [...el.querySelectorAll("[data-slot=card-title]")].map((n) => n.textContent);
    expect(titles[0]).toContain("Varsity LD");
    expect(el.querySelector("[data-preferred-format=true]")?.textContent).toContain("Varsity LD");
    expect(text(el)).toContain("Your format");
    localStorage.removeItem("settings");
  });

  it("lists debate events above speech events", async () => {
    const byEvent = {
      "2": { id: 2, name: "Varsity LD", abbr: "VLD", type: "debate", ResultSets: [{ id: 21, tag: "final", label: "Final Places", createdAt: "2026-03-02T10:00:00Z" }] },
      "1": { id: 1, name: "Varsity Policy", abbr: "VCX", type: "debate", ResultSets: [{ id: 11, tag: "prelim_seed", label: "Prelim Seeds", createdAt: "2026-03-01T10:00:00Z" }] },
      "3": { id: 3, name: "Dramatic Interpretation", abbr: "DI", type: "speech", ResultSets: [{ id: 31, tag: "prelim_seed", label: "Prelim Seeds", createdAt: "2026-03-02T10:00:00Z" }] },
    };
    const el = await render(
      <ResultsPage tournId={5} />,
      contextValue({
        client: clientWith((path) => {
          if (path.endsWith("/rounds")) return [];
          if (path.endsWith("/results")) return byEvent;
          return resultsHandler(path);
        }),
      }),
    );
    const titles = [...el.querySelectorAll("[data-slot=card-title]")].map((n) => n.textContent);
    expect(titles.join("|")).toBe("Varsity LD (VLD)|Varsity Policy (VCX)|Dramatic Interpretation (DI)");
  });

  it("shows a failed load", async () => {
    const client = clientWith(() => new Response(JSON.stringify({ detail: "Nope" }), { status: 500 }));
    const el = await render(<ResultsPage tournId={5} />, contextValue({ client }));
    expect(el.querySelector('[role="alert"]')?.textContent).toBe("Nope");
  });

  function contextFor(body: unknown) {
    return contextValue({ client: clientWith(() => body) });
  }

  it("adds the simulated live rounds above the demo tournament's results", async () => {
    const el = await render(
      <ResultsPage tournId={DEMO_TOURN_ID} />,
      contextValue({ client: clientWith((path) => (path.endsWith("/rounds") ? [round(1, 1, "VCX")] : resultsHandler(path))) }),
    );
    expect(text(el)).toContain("Varsity Policy (VCX)");
  });
});

describe("LiveNowList", () => {
  /** A moment at which `roundId`'s simulated round is live. */
  function liveAt(r: PublishedRound): number {
    for (let now = 0; now < 60 * 60_000; now += 5_000) if (liveRoundState(r.id, r.Event.abbr, r.Event.type, now).phase === "live") return now;
    throw new Error("never live");
  }

  it("shows nothing before the clock starts or when no round is live", async () => {
    const live = round(1, 1, "VCX");
    const quiet = await render(<LiveNowList tournId={DEMO_TOURN_ID} rounds={[]} at={liveAt(live)} />);
    expect(quiet.innerHTML).toBe("");
    let idleAt = 0;
    while (liveRoundState(live.id, "VCX", "debate", idleAt).phase === "live") idleAt += 5_000;
    const idle = await render(<LiveNowList tournId={DEMO_TOURN_ID} rounds={[live]} at={idleAt} />);
    expect(idle.innerHTML).toBe("");
  });

  it("lists only each event's latest live round, sorted by event name", async () => {
    const early = round(1, 1, "VCX");
    const late = round(4, 2, "VCX", { label: "Round Two" });
    const ld = round(2, 1, "VLD");
    const at = liveAt(early);
    const all = [early, late, ld];
    const expected = new Map<number, PublishedRound>();
    for (const r of all) {
      if (liveRoundState(r.id, r.Event.abbr, r.Event.type, at).phase !== "live") continue;
      const seen = expected.get(r.Event.id);
      if (!seen || r.name > seen.name) expected.set(r.Event.id, r);
    }
    const el = await render(<LiveNowList tournId={DEMO_TOURN_ID} rounds={all} at={at} />);
    expect(text(el)).toContain("Live now (simulated)");
    const hrefs = [...el.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toHaveLength(expected.size);
    for (const r of expected.values()) expect(hrefs.some((h) => h?.endsWith(`/${r.Event.abbr}/${r.name}`))).toBe(true);
    expect(el.querySelectorAll("[data-live-phase]").length).toBe(expected.size);
  });
});

describe("TabroomTournamentPage", () => {
  it("frames Tabroom's own page for the tournament, and links out when the iframe does not load", async () => {
    const el = await render(<TabroomTournamentPage tournId={321} name="Glenbrooks" />);
    const frame = el.querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe("https://beta.tabroom.com/invite/321");
    expect(frame.getAttribute("title")).toBe("Tabroom: Glenbrooks");
    expect(text(el)).toContain("Glenbrooks overview");
    const link = el.querySelector('a[href="https://beta.tabroom.com/invite/321"]')! as HTMLAnchorElement;
    expect(link.target).toBe("_blank");
    expect(text(link)).toContain("Open Tabroom registration page");
  });

  it("shows no ballot link when the host has no ballot API", async () => {
    const el = await render(<TabroomTournamentPage tournId={321} name="Glenbrooks" />);
    expect(el.querySelector('a[href*="/ballot"]')).toBeNull();
    expect(text(el)).not.toContain("Submit ballot");
  });

  it("falls back to the id and a generic back link without a name", async () => {
    const el = await render(<TabroomTournamentPage tournId={321} />);
    expect(el.querySelector("iframe")?.getAttribute("title")).toBe("Tabroom: 321");
    expect(text(el)).toContain("Tournament overview");
  });
});

describe("TournamentInvitePage", () => {
  const invite: TournamentInvite = {
    id: 9,
    name: "Spring Open",
    city: "Austin",
    state: "TX",
    country: "US",
    tz: "America/Chicago",
    webname: "spring",
    start: "2026-03-06T15:00:00Z",
    end: "2026-03-08T23:00:00Z",
    reg_start: null,
    reg_end: "2026-03-01T06:00:00Z",
    Files: [
      { id: 1, label: "Invitation", filename: "invite.pdf", tag: null },
      { id: 2, label: null, filename: null, tag: null },
      { id: 3, label: null, filename: "rules & regs.pdf", tag: null },
    ],
    Webpages: [
      { id: 7, title: "Housing", content: "<p>Hotel &amp; <b>food</b></p><p>Rooms&nbsp;at 5&lt;6&gt;</p><br/>\n\n\n\n<div>&quot;ok&quot; &#39;fine&#39;</div>" },
      { id: 8, title: null, content: null },
    ],
    Events: [
      { id: 1, abbr: "VCX", name: "Varsity Policy", type: "debate", fee: 40, settings: { currency: "$" }, metadata: { entryCount: 12 } },
      { id: 2, abbr: "OO", name: "Oratory", type: "speech", fee: null },
      { id: 3, abbr: "JV", name: "JV LD", type: "debate", fee: 0, settings: { currency: "€" } },
    ],
    Contacts: [
      { id: 1, first: "Pat", last: "Lee", email: "pat@example.com" },
      { id: 2, first: "Sam", last: null, email: null },
    ],
  };

  // The fact cards are TournamentInviteSummary (main page, outside the
  // invitation modal); the modal body is TournamentInvitePage.
  const withSummary = (inv: TournamentInvite) => (
    <>
      <TournamentInviteSummary invite={inv} />
      <TournamentInvitePage invite={inv} />
    </>
  );

  it("shows dates, place and registration deadline in the tournament's time zone", async () => {
    const el = await render(<TournamentInviteSummary invite={invite} />);
    const facts = [...el.querySelectorAll("[data-invite-summary] > *")].map((card) => [
      card.querySelector("dt")?.textContent,
      card.querySelector("dd")?.textContent,
    ]);
    expect(facts.slice(0, 3)).toEqual([
      ["Dates", "Mar 6, 2026 – Mar 8, 2026"],
      ["Location", "Austin, TX, US"],
      ["Tabroom registration", "Closes Mar 1, 12:00 AM CST"],
    ]);
    expect(el.querySelector("[data-invite-summary]")?.className).toMatch(/grid-cols-2/);
    expect([...el.querySelectorAll("[data-invite-summary] [data-slot=card]")].every((card) => card.className.includes("p-2"))).toBe(true);
  });

  it("leaves the events and fees table out of the invitation", async () => {
    const el = await render(<TournamentInvitePage invite={invite} />);
    expect(text(el)).not.toContain("Events (3)");
    expect(el.querySelector("table")).toBeNull();
    expect(text(el)).not.toContain("Varsity Policy");
  });

  it("links documents that have a file, and shows the rest as plain text", async () => {
    const el = await render(withSummary(invite));
    const summaryHrefs = [...el.querySelectorAll('[data-invite-summary] a[target="_blank"]')].map((a) => a.getAttribute("href"));
    expect(summaryHrefs).toEqual([
      "https://s3.amazonaws.com/tabroom-files/tourns/9/postings/1/invite.pdf",
      "https://s3.amazonaws.com/tabroom-files/tourns/9/postings/3/rules%20%26%20regs.pdf",
    ]);
    const documents = [...el.querySelectorAll("h2, [data-slot=card-title]")].find((n) => n.textContent === "Documents")!.closest("[data-slot=card]")!;
    const links = [...documents.querySelectorAll('a[target="_blank"]')];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(summaryHrefs);
    expect(links[1].textContent).toBe("rules & regs.pdf");
    expect(text(el)).toContain("Invitation");
    expect(text(el.querySelector("[data-invite-summary]"))).toContain("Housing");
    expect(el.querySelector('[data-invite-summary] a[href="/tournament/9#page-7"]')).not.toBeNull();
  });

  it("lists contacts, with a mail link only for those with an email", async () => {
    const el = await render(withSummary(invite));
    expect(text(el)).toContain("Pat Lee");
    expect(text(el)).toContain("Sam");
    expect([...el.querySelectorAll('a[href^="mailto:"]')].map((a) => a.getAttribute("href"))).toEqual([
      "mailto:pat@example.com",
      "mailto:pat@example.com",
    ]);
    expect(el.querySelector('[data-invite-summary] a[href="mailto:pat@example.com"]')).not.toBeNull();
  });

  it("renders tournament-authored pages as text, never as markup", async () => {
    const el = await render(<TournamentInvitePage invite={invite} />);
    const housing = el.querySelector("#page-7")!;
    expect(housing.textContent).toContain("Housing");
    expect(housing.querySelector("b")).toBeNull();
    expect(housing.querySelector("p.whitespace-pre-line")?.textContent).toBe("Hotel & food\nRooms at 5<6>\n\n\"ok\" 'fine'");
    expect(el.querySelector("#page-8")?.textContent).toContain("Information");
  });

  it("explains empty sections and missing facts", async () => {
    const bare: TournamentInvite = { ...invite, city: null, state: null, country: null, reg_end: null, Events: [], Files: [], Contacts: [], Webpages: [] };
    const el = await render(withSummary(bare));
    expect(text(el)).not.toContain("No events posted yet.");
    expect(text(el)).toContain("No documents posted.");
    expect(text(el)).toContain("No contacts listed.");
    const facts = [...el.querySelectorAll("[data-invite-summary] dd")].map((dd) => dd.textContent);
    expect(facts.slice(0, 3)).toEqual(["Mar 6, 2026 – Mar 8, 2026", "—", "—"]);
  });

  it("adds registration open and sidebar deadlines and upload links from a live Tabroom scrape", async () => {
    const liveInvite: TournamentInvite = {
      ...invite,
      id: 42420,
      name: "WASDL LD Policy and Congress 3",
      city: "Fairfax",
      state: "VA",
      tz: "America/New_York",
      start: "2026-12-19T12:00:00.000Z",
      end: "2026-12-20T00:00:00.000Z",
      reg_start: "2026-11-22T15:00:00.000Z",
      reg_end: "2026-12-16T02:00:00.000Z",
      Files: [
        { id: 74101, label: "WASDL Policy 3 Awards", filename: "WASDL-3-CX-Awards.pdf", tag: null },
        { id: 74000, label: "Student Congress Legislation Packet", filename: "WASDL3LegislationPacket.pdf", tag: null },
      ],
      Webpages: [],
      Contacts: [{ id: 1, first: "Mark", last: "Deaton", email: "mdeaton@fcps.edu" }],
    };
    const sidebar = {
      groups: [
        {
          title: "Pages & Uploads",
          links: [
            { label: "WASDL Policy 3 Awards", href: "https://s3.amazonaws.com/tabroom-files/tourns/42420/postings/74101/WASDL-3-CX-Awards.pdf", download: true },
            { label: "Supplemental Legislation", href: "https://s3.amazonaws.com/tabroom-files/tourns/42420/postings/74036/D1210.pdf", download: true },
          ],
        },
        { title: "Locations", links: [{ label: "Fairfax High School", href: "https://maps.example/fairfax" }] },
        { title: "Circuits", links: [{ label: "WASDL", href: "https://www.tabroom.com/index/circuit/index.mhtml?circuit_id=29" }] },
      ],
      pastEditions: null,
      deadlines: [
        { label: "Tournament Dates", value: "Dec 19 2026" },
        { label: "Registration Opens", value: "Sun Nov 22 at 7:00 AM" },
        { label: "Registration Closes", value: "Tue Dec 15 at 6:00 PM" },
        { label: "Fees Freeze After", value: "Fri Dec 18 at 6:00 PM", note: "After this date, you still must pay entry fees for dropped entries" },
        { label: "Judge Information Due", value: "Thu Dec 17 at 6:00 PM" },
        { label: "Drop online until", value: "Fri Dec 18 at 6:00 PM" },
      ],
      tz: "PST",
    };
    const client = clientWith((path) => {
      if (!path.startsWith("/api/tabroom-beta")) return new Response("{}", { status: 404 });
      if (path.includes("/sidebar/")) return sidebar;
      if (path.includes("/invite")) return liveInvite;
      return {};
    }, { liveApiBase: "/api/tabroom-beta" });
    await client.invite(42420);
    const el = await render(<TournamentInviteSummary invite={liveInvite} />, contextValue({ client }));
    await settle();
    const summary = text(el.querySelector("[data-invite-summary]"));
    expect(summary).toContain("Registration Opens");
    expect(summary).toContain("Nov 22");
    expect(summary).toContain("Fees Freeze After (PST)");
    expect(summary).toContain("Fri Dec 18 at 6:00 PM");
    expect(summary).toContain("Judge Information Due (PST)");
    expect(summary).not.toContain("Drop online until");
    expect(summary).toContain("WASDL Policy 3 Awards");
    expect(summary).toContain("Supplemental Legislation");
    expect(summary).toContain("Student Congress Legislation Packet");
    expect(summary).toContain("Fairfax High School");
    expect(el.querySelector('[data-invite-summary] a[href*="circuit_id=29"]')).toBeNull();
    expect(el.querySelector('[data-invite-summary] a[href="https://s3.amazonaws.com/tabroom-files/tourns/42420/postings/74036/D1210.pdf"]')).not.toBeNull();
    expect(el.querySelector("[data-invite-summary] [title='After this date, you still must pay entry fees for dropped entries']")).not.toBeNull();
  });
});

describe("TournamentInviteLinks", () => {
  const invite: TournamentInvite = {
    id: 9,
    name: "Spring Open",
    city: "Austin",
    state: "TX",
    country: "US",
    tz: "America/Chicago",
    webname: "spring",
    start: "2026-03-06T15:00:00Z",
    end: "2026-03-08T23:00:00Z",
    reg_start: null,
    reg_end: "2026-03-01T06:00:00Z",
    Files: [{ id: 1, label: "Invitation", filename: "invite.pdf", tag: null }],
    Webpages: [{ id: 7, title: "Housing", content: "<p>Hotel</p>" }],
    Events: [],
    Contacts: [],
  };

  it("opens the invitation modal from the top links, with the compact cards inside", async () => {
    let open = false;
    const el = await render(
      <TournamentInviteLinks invite={invite} open={open} pageId={null} onOpen={() => { open = true; }} onClose={() => { open = false; }} />,
    );
    expect(el.querySelector("[data-invite-links]")).not.toBeNull();
    expect(el.querySelector('a[href="https://s3.amazonaws.com/tabroom-files/tourns/9/postings/1/invite.pdf"]')).not.toBeNull();
    expect(el.querySelector("[role=dialog]")).toBeNull();
    const opened = await render(
      <TournamentInviteLinks invite={invite} open pageId={7} onOpen={() => undefined} onClose={() => undefined} />,
    );
    const dialog = opened.querySelector("[role=dialog]")!;
    expect(dialog).not.toBeNull();
    expect(text(dialog)).toContain("Spring Open invitation");
    // The fact cards moved out of the modal onto the tournament page.
    expect(dialog.querySelector("[data-invite-summary]")).toBeNull();
    expect(text(dialog)).toContain("Schedule");
    expect(text(dialog)).toContain("Housing");
    await click(opened.querySelector("[aria-label='Close invitation']"));
  });
});

describe("TournamentPricingDialog", () => {
  const events = [
    { id: 1, abbr: "VCX", name: "Varsity Policy", type: "debate", fee: 40, settings: { currency: "$" }, metadata: { entryCount: 12 } },
    { id: 2, abbr: "OO", name: "Oratory", type: "speech", fee: null },
    { id: 3, abbr: "JV", name: "JV LD", type: "debate", fee: 0, settings: { currency: "€" } },
  ];

  it("renders nothing while closed", async () => {
    const el = await render(<TournamentPricingDialog open={false} events={events} onClose={() => undefined} />);
    expect(el.querySelector("[role=dialog]")).toBeNull();
    expect(text(el)).not.toContain("Varsity Policy");
  });

  it("lists events with entries and fees in the Pricing modal, using a dash for what is unknown", async () => {
    let closed = false;
    const el = await render(
      <TournamentPricingDialog
        open
        events={events}
        onClose={() => {
          closed = true;
        }}
      />,
    );
    const dialog = el.querySelector("[role=dialog]")!;
    expect(text(dialog)).toContain("Pricing");
    const rows = [...dialog.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((td) => td.textContent));
    expect(rows).toEqual([
      ["Varsity Policy VCX", "debate", "12", "$40"],
      ["Oratory OO", "speech", "—", "—"],
      ["JV LD JV", "debate", "—", "€0"],
    ]);
    await click(el.querySelector("[aria-label='Close pricing']"));
    expect(closed).toBe(true);
  });

  it("says so when no events are posted", async () => {
    const el = await render(<TournamentPricingDialog open events={[]} onClose={() => undefined} />);
    expect(text(el)).toContain("No events posted yet.");
  });
});
