// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { JudgeProfile } from "../src/paradigms";
import { JudgeLookupCard } from "../src/ui/JudgeLookupCard";
import { vi } from "vite-plus/test";
import { click, render, text, unmountAll } from "./helpers/dom";

afterEach(() => unmountAll());

const profile = (over: Partial<JudgeProfile> = {}): JudgeProfile => ({
  personId: 777,
  name: "Sam Lee",
  paradigmHtml: "<p>Tech over truth. Speed is fine.</p>",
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
      roundDate: "2021-02-01",
      roundLabel: "Quarters",
      eventAbbr: "VLD",
      affTeam: "C",
      affLabel: "Aff",
      negTeam: "D",
      negLabel: "Neg",
      vote: "Neg",
      panelVote: "Aff",
      record: "2-1",
    },
  ],
  certifications: [{ label: "NSDA", description: null }],
  source: "tabroom-api",
  syncedAt: "2025-12-01T00:00:00.000Z",
  ...over,
});

describe("JudgeLookupCard", () => {
  it("shows loading and not-found states", async () => {
    const loading = await render(<JudgeLookupCard name="Sam Lee" profile={undefined} />);
    expect(text(loading)).toContain("Looking up Sam Lee");
    unmountAll();
    const missing = await render(<JudgeLookupCard name="Sam Lee" profile={null} />);
    expect(text(missing)).toContain("No Tabroom paradigm or judging record found");
  });

  it("lays out compact stats with shadcn card, badges, progress and recent rounds", async () => {
    const el = await render(
      <JudgeLookupCard
        name="Sam Lee"
        profile={profile()}
        school="Harker"
        tabroomUrl="https://www.tabroom.com/index/paradigm.mhtml?judge_person_id=777"
      />,
    );
    const card = el.querySelector("[data-judge-lookup]")!;
    expect(card.getAttribute("data-slot")).toBe("card");
    expect(text(card)).toContain("Sam Lee");
    expect(text(card)).toContain("Harker");
    expect(text(card)).toContain("5y judging");
    expect(text(card)).toContain("2 rounds");
    expect(text(card)).toContain("VPF");
    expect(card.querySelector("[data-judge-aff-neg] [data-slot='progress']")).not.toBeNull();
    expect(card.querySelector("[data-judge-paradigm-excerpt]")?.textContent).toContain("Tech over truth");
    expect(text(card)).toContain("Glenbrooks");
    expect(card.querySelector('a[href*="judge_person_id=777"]')).not.toBeNull();
  });

  it("offers the full paradigm when it can open it, and marks certified judges", async () => {
    const plain = await render(<JudgeLookupCard name="Sam Lee" profile={profile()} />);
    expect(plain.querySelector("[data-judge-open-full]")).toBeNull();
    expect(text(plain)).not.toContain("Certified");
    unmountAll();

    const onOpenFull = vi.fn();
    const el = await render(
      <JudgeLookupCard
        name="Sam Lee"
        profile={profile({ siteCertification: { label: "Debate AI certified judge", score: 12, total: 12, version: 1, certifiedAt: "2026-12-01T00:00:00.000Z" } })}
        onOpenFull={onOpenFull}
      />,
    );
    expect(text(el)).toContain("Certified");
    await click(el.querySelector("[data-judge-open-full]"));
    await click(el.querySelector('button[title="Full paradigm and qualifications"]'));
    expect(onOpenFull).toHaveBeenCalledTimes(2);
  });
});
