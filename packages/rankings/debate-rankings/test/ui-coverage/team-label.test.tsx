// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { click, flush, mount, type Mounted } from "../helpers/mount";

const m = vi.hoisted(() => ({ logo: undefined as unknown }));

vi.mock("../../src/leaderboard/lib/school-art-settings", () => ({ useSchoolLogo: () => m.logo }));
vi.mock("../../src/leaderboard/team-label/TeamStatsCardBody", () => ({
  default: ({ query, href }: { query: { school?: string | null; debaters?: string | null }; href?: string }) => (
    <div data-testid="stats-body">{`${query.school}|${query.debaters}|${href ?? ""}`}</div>
  ),
}));

import {
  TeamCodeLabel,
  TeamHoverProvider,
  TeamLabel,
  TeamRankBadge,
  rankBadgeScale,
  rankBadgeStyle,
  teamRankStats,
} from "../../src/leaderboard/team-label/TeamLabel";

/** Hover cards share one provider in production; tests wrap the same way. */
const withHover = (node: ReactNode) => <TeamHoverProvider>{node}</TeamHoverProvider>;

(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let view: Mounted | null = null;
beforeEach(() => {
  m.logo = undefined;
});
afterEach(async () => {
  await view?.unmount();
  view = null;
});

const pill = (root: HTMLElement) => root.querySelector("[data-team-label]") as HTMLElement;

describe("TeamLabel", () => {
  it("renders nothing without school or debaters", async () => {
    view = await mount(<TeamLabel />);
    expect(view.container.innerHTML).toBe("");
  });

  it("draws a stacked pill with linked school and debaters on the neg side", async () => {
    view = await mount(<TeamLabel school="Harker" debaters="Le & Luo" side="neg" href="/@a" schoolHref="/s/harker" badge={<i id="b" />} />);
    const el = pill(view.container);
    expect(el.hasAttribute("data-stacked")).toBe(true);
    expect(el.getAttribute("data-side")).toBe("neg");
    expect(el.getAttribute("title")).toBe("Harker Le & Luo");
    expect(el.className).toContain("border-red-500/80");
    expect(el.className).toContain("bg-red-50/95");
    expect(el.querySelector('a[href="/s/harker"]')?.textContent).toBe("Harker");
    expect(el.querySelector('a[href="/@a"]')?.textContent).toBe("Le & Luo");
    expect(el.querySelector("#b")).not.toBeNull();
  });

  it("draws an unstacked aff pill for a school alone and plain debaters without links", async () => {
    view = await mount(<TeamLabel school="Harker" />);
    let el = pill(view.container);
    expect(el.hasAttribute("data-stacked")).toBe(false);
    expect(el.className).toContain("border-blue-500/80");
    expect(el.className).not.toContain("bg-blue-50/95");
    expect(el.querySelector("a")).toBeNull();
    expect(el.textContent).toBe("Harker");

    await view.rerender(<TeamLabel debaters="LL" title="Custom" bare className="x" />);
    el = pill(view.container);
    expect(el.getAttribute("title")).toBe("Custom");
    expect(el.className).not.toContain("rounded-md border");
    expect(el.className).toContain("x");
    expect(el.querySelector("a")).toBeNull();
    expect(el.textContent).toBe("LL");
  });

  it("renders only a badge when the debaters are missing", async () => {
    view = await mount(<TeamLabel school="Harker" badge={<b id="only" />} />);
    expect(pill(view.container).querySelector("#only")).not.toBeNull();
  });

  it("shows a function logo with the school name kept for screen readers", async () => {
    m.logo = (props: { className?: string }) => <svg data-testid="logo" className={props.className} />;
    view = await mount(<TeamLabel school="Harker" debaters="LL" />);
    expect(view.container.querySelector('[data-testid="logo"]')).not.toBeNull();
    expect(view.container.querySelector(".sr-only")?.textContent).toBe("Harker");
  });

  it("shows an image logo from a string or an object with src", async () => {
    m.logo = "/logos/harker.png";
    view = await mount(<TeamLabel school="Harker" />);
    expect(view.container.querySelector("img")?.getAttribute("src")).toBe("/logos/harker.png");
    expect(view.container.querySelector("img")?.getAttribute("title")).toBe("Harker");
    m.logo = { src: "/logos/obj.png" };
    await view.rerender(<TeamLabel school="Harker" />);
    expect(view.container.querySelector("img")?.getAttribute("src")).toBe("/logos/obj.png");
  });
});

describe("TeamHoverCard", () => {
  const openCard = () => document.querySelector("[data-team-hover-card]");

  it("stays closed with no stats and opens on click with the label's own school and debaters", async () => {
    const parentClick = vi.fn();
    view = await mount(
      withHover(
        <div onClick={parentClick}>
          <TeamLabel school="Harker" debaters="Le & Luo" href="/@h" stats={{ year: 2024 }} side="neg" />
        </div>,
      ),
    );
    expect(openCard()).toBeNull();
    await click(pill(view.container));
    expect(parentClick).not.toHaveBeenCalled();
    const card = openCard() as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.className).toContain("border-t-red-500/80");
    await flush();
    expect(document.querySelector('[data-testid="stats-body"]')?.textContent).toBe("Harker|Le & Luo|/@h");
    await click(card);
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("opens with Enter and Space but ignores other keys", async () => {
    view = await mount(withHover(<TeamLabel school="Harker" debaters="LL" stats={{}} />));
    const key = (key: string) =>
      flush(() => {
        pill(view!.container).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      });
    await key("a");
    expect(openCard()).toBeNull();
    await key("Enter");
    expect(openCard()).not.toBeNull();
    expect(openCard()?.className).toContain("border-t-blue-500/80");
  });

  it("opens on Space and prevents the page from scrolling", async () => {
    view = await mount(withHover(<TeamLabel school="Harker" debaters="LL" stats={{}} />));
    const event = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    await flush(() => {
      pill(view!.container).dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(openCard()).not.toBeNull();
  });

  it("opens on focus and loads the card body once opened", async () => {
    view = await mount(withHover(<TeamLabel school="Harker" debaters="LL" stats={{}} />));
    await flush(() => {
      pill(view!.container).dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(openCard()).not.toBeNull();
  });
});

describe("TeamCodeLabel", () => {
  const ranking = { school: "Harker", name: "Le & Luo", rank: 4, adjustedRating: 90, matches: 30 };

  it("uses the ranking row's school and names and shows the rank badge without its own tooltip", async () => {
    view = await mount(withHover(<TeamCodeLabel label="Harker LL" ranking={ranking} showRank side="aff" />));
    const text = pill(view.container).textContent ?? "";
    expect(text).toContain("Harker");
    expect(text).toContain("Le & Luo");
    expect(text).toContain("#4");
    expect(view.container.querySelector("[data-team-rank]")?.getAttribute("data-state")).toBeNull();
  });

  it("falls back to the code's school and initials with no badge when not ranked", async () => {
    view = await mount(<TeamCodeLabel label="Harker LL" showRank hoverCard={false} />);
    expect(pill(view.container).textContent).toContain("LL");
    expect(view.container.querySelector("[data-team-rank]")).toBeNull();
  });
});

describe("rank badge helpers", () => {
  it("scales from the largest crowned #1 down to a gray floor", () => {
    expect(rankBadgeScale(1)).toEqual({ t: 0, colorPercent: 100, fontSize: 12, crown: true });
    expect(rankBadgeScale(0.2).crown).toBe(true);
    const mid = rankBadgeScale(7);
    expect(mid.crown).toBe(false);
    expect(mid.colorPercent).toBeLessThan(100);
    expect(mid.colorPercent).toBeGreaterThan(30);
    expect(rankBadgeScale(500)).toEqual({ t: 1, colorPercent: 30, fontSize: 9, crown: false });
  });

  it("styles the fill by side, solid at #1 and mixed with gray below", () => {
    expect(rankBadgeStyle(1).backgroundColor).toBe("#2563eb");
    expect(rankBadgeStyle(1, "neg").backgroundColor).toBe("#dc2626");
    expect(rankBadgeStyle(30, "neg").backgroundColor).toMatch(/^color-mix\(in oklab, #dc2626 \d+%, #6b7280\)$/);
    expect(rankBadgeStyle(1)).toMatchObject({ fontSize: "12px", lineHeight: "17px" });
  });

  it("lists current-season stats including win rates, rounded to whole percents", () => {
    expect(teamRankStats({ school: "a", name: "b", rank: 2, matches: 40, affWinRate: 50, negWinRate: 66.66, affElimWinRate: null, negElimWinRate: 80 })).toEqual([
      ["Rank", "#2"],
      ["Rounds", "40"],
      ["Win % aff / neg", "50% / 67%"],
      ["Elim win % aff / neg", "— / 80%"],
    ]);
    expect(teamRankStats({ school: "a", name: "b", rank: 2, adjustedRating: 1500 })[1][0]).toBe("Rating");
  });

  it("names a past season and its rating", () => {
    expect(teamRankStats({ school: "a", name: "b", rank: 3, season: 2016, rating: 1234.567 })).toEqual([
      ["Season", "2015-16"],
      ["Rank", "#3"],
      ["Rating", "1234.57"],
    ]);
    expect(teamRankStats({ school: "a", name: "b", rank: 3, season: 2016 })).toHaveLength(2);
  });
});

describe("TeamRankBadge", () => {
  it("crowns #1 and describes itself for screen readers", async () => {
    view = await mount(<TeamRankBadge ranking={{ school: "Harker", name: "LL", rank: 1, matches: 5 }} tooltip={false} />);
    const chip = view.container.querySelector("[data-team-rank]") as HTMLElement;
    expect(chip.hasAttribute("data-rank-top")).toBe(true);
    expect(chip.querySelector("svg")).not.toBeNull();
    expect(chip.getAttribute("aria-label")).toBe("Harker LL: Rank #1, Rounds 5");
  });

  it("is plain gray below #1 and shows a tooltip with the stats on hover", async () => {
    view = await mount(<TeamRankBadge ranking={{ school: "Harker", name: "LL", rank: 9, matches: 5 }} side="neg" />);
    const chip = view.container.querySelector("[data-team-rank]") as HTMLElement;
    expect(chip.hasAttribute("data-rank-top")).toBe(false);
    expect(chip.querySelector("svg")).toBeNull();
    expect(chip.className).toContain("bg-gray-500");
    await flush(() => {
      chip.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(document.body.textContent).toContain("Rounds");
  });
});
