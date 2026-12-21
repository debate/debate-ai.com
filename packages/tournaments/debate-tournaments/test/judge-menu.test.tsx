// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JudgeProfile } from "../src/paradigms";
import { TournamentJudgeMenu, splitJudgeSearchName, tabroomJudgeMenuGroups } from "../src/ui/TournamentJudgeMenu";
import { click, render, settle, text, type as typeInto, unmountAll } from "./helpers/dom";

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
  document.querySelectorAll("[data-tournament-judge-menu]").forEach((n) => n.remove());
});

/** Panel is portalled to `document.body`, not under the React mount root. */
const panel = () => document.querySelector("[data-tournament-judge-menu]") as HTMLElement | null;
const trigger = (el: HTMLElement) => el.querySelector('button[aria-label="Judges"]') as HTMLButtonElement;
const headings = () => [...(panel()?.querySelectorAll("h3") ?? [])].map((h) => h.textContent);
const hrefs = () => [...(panel()?.querySelectorAll("a") ?? [])].map((a) => [a.textContent, a.getAttribute("href")]);

const sampleProfile = (over: Partial<JudgeProfile> = {}): JudgeProfile => ({
  personId: 777,
  name: "Sam Lee",
  paradigmHtml: "<p>Tech over truth. Theory is fine.</p>",
  lastReviewed: "2025-09-01T00:00:00.000Z",
  record: [
    {
      Tourn: { id: 1, name: "Glenbrooks" },
      roundDate: "2025-11-21",
      roundLabel: "R2",
      eventAbbr: "VPF",
      affTeam: "A",
      affLabel: "Pro",
      negTeam: "B",
      negLabel: "Con",
      vote: "Pro",
      panelVote: "Pro",
      record: "1-0",
    },
    {
      Tourn: { id: 2, name: "Blake" },
      roundDate: "2020-01-15",
      roundLabel: "R1",
      eventAbbr: "VPF",
      affTeam: "C",
      affLabel: "Pro",
      negTeam: "D",
      negLabel: "Con",
      vote: "Con",
      panelVote: "Pro",
      record: "2-1",
    },
  ],
  certifications: [{ label: "NSDA", description: null }],
  source: "tabroom-api",
  syncedAt: "2025-12-01T00:00:00.000Z",
  ...over,
});

describe("splitJudgeSearchName", () => {
  it("needs a first and last name", () => {
    expect(splitJudgeSearchName("")).toBeNull();
    expect(splitJudgeSearchName("Sam")).toBeNull();
    expect(splitJudgeSearchName("  Sam   Lee  ")).toEqual({ first: "Sam", last: "Lee" });
    expect(splitJudgeSearchName("Sam Middle Lee")).toEqual({ first: "Sam", last: "Middle Lee" });
  });
});

describe("tabroomJudgeMenuGroups", () => {
  it("builds Judging and Your Account links without person_id when unknown", () => {
    const groups = tabroomJudgeMenuGroups(null);
    expect(groups.map((g) => g.title)).toEqual(["Judging", "Your Account"]);
    const byLabel = Object.fromEntries(groups.flatMap((g) => g.links.map((l) => [l.label, l.href])));
    expect(byLabel).toMatchObject({
      Upcoming: "https://www.tabroom.com/user/judge/index.mhtml",
      History: "https://www.tabroom.com/user/judge/history.mhtml",
      "Standing Conflicts": "https://www.tabroom.com/user/judge/conflicts.mhtml",
      "Your Paradigm": "https://www.tabroom.com/user/judge/paradigm.mhtml",
      "Judge Certifications": "https://www.tabroom.com/user/judge/certifications.mhtml",
      "Offer Hired Judging": "https://www.tabroom.com/user/judge/hire.mhtml",
      "Edit Live Updates/Parent Memos": "https://www.tabroom.com/user/unfollow.mhtml",
      "Create a new school/team": "https://www.tabroom.com/user/chapter/create.mhtml",
      "Request a new tournament": "https://www.tabroom.com/user/tourn/request.mhtml",
      "Link your account to a judge": "https://www.tabroom.com/user/judge/search.mhtml",
      "Link your account to a competitor": "https://www.tabroom.com/user/student/search.mhtml",
    });
  });

  it("appends person_id to History and Offer Hired Judging when known", () => {
    const byLabel = Object.fromEntries(tabroomJudgeMenuGroups(26827).flatMap((g) => g.links.map((l) => [l.label, l.href])));
    expect(byLabel.History).toBe("https://www.tabroom.com/user/judge/history.mhtml?person_id=26827");
    expect(byLabel["Offer Hired Judging"]).toBe("https://www.tabroom.com/user/judge/hire.mhtml?person_id=26827");
    expect(byLabel.Upcoming).toBe("https://www.tabroom.com/user/judge/index.mhtml");
  });
});

describe("TournamentJudgeMenu", () => {
  it("opens a dropdown with Judge Lookup plus Judging and Your Account Tabroom links", async () => {
    const el = await render(<TournamentJudgeMenu personId={26827} loadPersonId={false} />);
    expect(trigger(el).getAttribute("aria-expanded")).toBe("false");
    expect(panel()).toBeNull();

    await click(trigger(el));
    expect(trigger(el).getAttribute("aria-expanded")).toBe("true");
    expect(trigger(el).getAttribute("aria-controls")).toBe(panel()!.id);
    expect(headings()).toEqual(["Judge Lookup", "Judging", "Your Account"]);
    expect(panel()!.querySelector("[data-judge-lookup-search]")).not.toBeNull();

    const links = hrefs();
    expect(links).toContainEqual(["Upcoming", "https://www.tabroom.com/user/judge/index.mhtml"]);
    expect(links).toContainEqual(["History", "https://www.tabroom.com/user/judge/history.mhtml?person_id=26827"]);
    expect(links).toContainEqual(["Offer Hired Judging", "https://www.tabroom.com/user/judge/hire.mhtml?person_id=26827"]);
    expect(links).toContainEqual(["Link your account to a competitor", "https://www.tabroom.com/user/student/search.mhtml"]);
    expect(panel()!.querySelector('a[href*="tabroom.com"]')?.getAttribute("target")).toBe("_blank");
  });

  it("looks a judge up by name and shows a compact Tabroom card", async () => {
    const lookupJudgeProfile = vi.fn(async () => sampleProfile());
    const el = await render(<TournamentJudgeMenu personId={null} loadPersonId={false} lookupJudgeProfile={lookupJudgeProfile} />);
    await click(trigger(el));
    await typeInto(panel()!.querySelector('input[aria-label="Search judge by name"]')!, "Sam Lee");
    await click(panel()!.querySelector('button[aria-label="Look up judge"]')!);
    await settle(10);
    expect(lookupJudgeProfile).toHaveBeenCalledWith({ personId: null, first: "Sam", last: "Lee" });
    const card = panel()!.querySelector("[data-judge-lookup]")!;
    expect(text(card)).toContain("Sam Lee");
    expect(text(card)).toContain("6y judging");
    expect(text(card)).toContain("2 rounds");
    expect(card.querySelector("[data-judge-paradigm-excerpt]")?.textContent).toContain("Tech over truth");
    expect(card.querySelector("[data-judge-aff-neg]")?.textContent).toMatch(/Aff/);
  });

  it("opens the whole paradigm and qualifications in a modal from the lookup card", async () => {
    const long = `<p>${"Tech over truth. ".repeat(80)}</p><h3>Kritiks</h3><p>Fine with them.</p>`;
    const lookupJudgeProfile = vi.fn(async () =>
      sampleProfile({
        paradigmHtml: long,
        siteCertification: { label: "Debate AI certified judge", score: 11, total: 12, version: 1, certifiedAt: "2026-12-01T00:00:00.000Z" },
      }),
    );
    const el = await render(<TournamentJudgeMenu personId={null} loadPersonId={false} lookupJudgeProfile={lookupJudgeProfile} />);
    await click(trigger(el));
    await typeInto(panel()!.querySelector('input[aria-label="Search judge by name"]')!, "Sam Lee");
    await click(panel()!.querySelector('button[aria-label="Look up judge"]')!);
    await settle(10);
    expect(text(panel()!.querySelector("[data-judge-lookup]"))).toContain("Certified");
    await click(panel()!.querySelector("[data-judge-open-full]"));
    expect(panel()).toBeNull();
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute("aria-label")).toBe("Sam Lee — paradigm");
    expect(dialog.querySelector("[data-paradigm]")?.innerHTML).toContain("<h3>Kritiks</h3>");
    const quals = dialog.querySelector("[data-judge-qualifications]")!;
    expect(text(quals)).toContain("Debate AI certified judge");
    expect(text(quals)).toContain("NSDA");
    expect(text(quals)).toContain("6 years judging");
    expect(text(quals)).toContain("Rounds judged2");
    await click(dialog.querySelector('button[aria-label="Close Sam Lee — paradigm overlay"]'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("asks for a first and last name before searching", async () => {
    const lookupJudgeProfile = vi.fn(async () => null);
    const el = await render(<TournamentJudgeMenu personId={null} loadPersonId={false} lookupJudgeProfile={lookupJudgeProfile} />);
    await click(trigger(el));
    await typeInto(panel()!.querySelector('input[aria-label="Search judge by name"]')!, "Sam");
    await click(panel()!.querySelector('button[aria-label="Look up judge"]')!);
    expect(lookupJudgeProfile).not.toHaveBeenCalled();
    expect(text(panel()!)).toContain("Enter a first and last name.");
  });

  it("portals the menu to document.body so a toolbar overflow clip cannot hide it", async () => {
    const el = await render(
      <div data-tournaments-controls="" className="flex overflow-x-auto" style={{ height: 36, width: 200 }}>
        <TournamentJudgeMenu personId={null} loadPersonId={false} />
      </div>,
    );
    await click(trigger(el));
    const menu = panel();
    expect(menu).not.toBeNull();
    expect(menu!.parentElement).toBe(document.body);
    expect(el.contains(menu)).toBe(false);
    expect(getComputedStyle(menu!).position).toBe("fixed");
    expect(menu!.getAttribute("role")).toBe("menu");
  });

  it("keeps menu links clickable without closing on their pointerdown", async () => {
    const el = await render(<TournamentJudgeMenu personId={null} loadPersonId={false} />);
    await click(trigger(el));
    const link = panel()!.querySelector('a[href*="tabroom.com"]')!;
    await act(async () => {
      link.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(panel()).not.toBeNull();
    expect(link.getAttribute("href")).toContain("tabroom.com");
  });

  it("loads person_id from the own-paradigm API when available", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("/api/judge-paradigms/me")) {
          return new Response(JSON.stringify({ tabroomPersonId: 99, verified: true, verifyCode: "x", markdown: "", html: "", updatedAt: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response("{}", { status: 404 });
      }),
    );
    const el = await render(<TournamentJudgeMenu />);
    await settle(10);
    await click(trigger(el));
    expect(hrefs()).toContainEqual(["History", "https://www.tabroom.com/user/judge/history.mhtml?person_id=99"]);
  });

  it("keeps History and Hire without person_id when signed out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("/api/judge-paradigms/me")) {
          return new Response(JSON.stringify({ error: "Sign in" }), { status: 401 });
        }
        return new Response("{}", { status: 404 });
      }),
    );
    const el = await render(<TournamentJudgeMenu />);
    await settle(10);
    await click(trigger(el));
    expect(hrefs()).toContainEqual(["History", "https://www.tabroom.com/user/judge/history.mhtml"]);
    expect(hrefs()).toContainEqual(["Offer Hired Judging", "https://www.tabroom.com/user/judge/hire.mhtml"]);
  });

  it("closes on Escape and on a click outside", async () => {
    const el = await render(<TournamentJudgeMenu personId={null} loadPersonId={false} />);
    await click(trigger(el));
    expect(panel()).not.toBeNull();
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(panel()).toBeNull();

    await click(trigger(el));
    await act(async () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(panel()).toBeNull();
  });

  it("toggles closed from its own button", async () => {
    const el = await render(<TournamentJudgeMenu personId={null} loadPersonId={false} />);
    await click(trigger(el));
    expect(text(panel()!)).toContain("Standing Conflicts");
    await click(trigger(el));
    expect(panel()).toBeNull();
  });
});
