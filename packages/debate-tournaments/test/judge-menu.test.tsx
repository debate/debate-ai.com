// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TournamentJudgeMenu, tabroomJudgeMenuGroups } from "../src/ui/TournamentJudgeMenu";
import { click, render, settle, text, unmountAll } from "./helpers/dom";

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

const panel = (el: HTMLElement) => el.querySelector("[role='menu']") as HTMLElement | null;
const trigger = (el: HTMLElement) => el.querySelector('button[aria-label="Judge"]') as HTMLButtonElement;
const headings = (el: HTMLElement) => [...el.querySelectorAll("h3")].map((h) => h.textContent);
const hrefs = (root: ParentNode) => [...root.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);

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
  it("opens a dropdown of Judging and Your Account Tabroom links", async () => {
    const el = await render(<TournamentJudgeMenu personId={26827} loadPersonId={false} />);
    expect(trigger(el).getAttribute("aria-expanded")).toBe("false");
    expect(panel(el)).toBeNull();

    await click(trigger(el));
    expect(trigger(el).getAttribute("aria-expanded")).toBe("true");
    expect(trigger(el).getAttribute("aria-controls")).toBe(panel(el)!.id);
    expect(headings(el)).toEqual(["Judging", "Your Account"]);

    const links = hrefs(panel(el)!);
    expect(links).toContainEqual(["Upcoming", "https://www.tabroom.com/user/judge/index.mhtml"]);
    expect(links).toContainEqual(["History", "https://www.tabroom.com/user/judge/history.mhtml?person_id=26827"]);
    expect(links).toContainEqual(["Offer Hired Judging", "https://www.tabroom.com/user/judge/hire.mhtml?person_id=26827"]);
    expect(links).toContainEqual(["Link your account to a competitor", "https://www.tabroom.com/user/student/search.mhtml"]);
    expect(panel(el)!.querySelector("a")?.getAttribute("target")).toBe("_blank");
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
    expect(hrefs(panel(el)!)).toContainEqual(["History", "https://www.tabroom.com/user/judge/history.mhtml?person_id=99"]);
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
    expect(hrefs(panel(el)!)).toContainEqual(["History", "https://www.tabroom.com/user/judge/history.mhtml"]);
    expect(hrefs(panel(el)!)).toContainEqual(["Offer Hired Judging", "https://www.tabroom.com/user/judge/hire.mhtml"]);
  });

  it("closes on Escape and on a click outside", async () => {
    const el = await render(<TournamentJudgeMenu personId={null} loadPersonId={false} />);
    await click(trigger(el));
    expect(panel(el)).not.toBeNull();
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(panel(el)).toBeNull();

    await click(trigger(el));
    await act(async () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(panel(el)).toBeNull();
  });

  it("toggles closed from its own button", async () => {
    const el = await render(<TournamentJudgeMenu personId={null} loadPersonId={false} />);
    await click(trigger(el));
    expect(text(el)).toContain("Standing Conflicts");
    await click(trigger(el));
    expect(panel(el)).toBeNull();
  });
});
