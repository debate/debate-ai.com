// @vitest-environment jsdom
/**
 * @fileoverview The interactive side of `NextSeasonPanel`: loading and failing
 * to load the poll, the signed-out view, building a ranked ballot (up to five
 * areas, removal on a second click), picking the format, saving, save errors,
 * and switching the results between all voters and one format's voters.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

const api = vi.hoisted(() => ({ fetchTopicAreaPoll: vi.fn(), castTopicAreaVote: vi.fn() }));
vi.mock("../src/lib/topic-areas/topic-area-poll", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/topic-areas/topic-area-poll")>()),
  fetchTopicAreaPoll: api.fetchTopicAreaPoll,
  castTopicAreaVote: api.castTopicAreaVote,
}));

const { NextSeasonPanel } = await import("../src/components/topic-explorer/TopicAreasExplorer");
const { MAX_RANKED_CHOICES } = await import("../src/lib/topic-areas/topic-area-poll");
const { mount, click, flush } = await import("./helpers/mount");

const AREAS = [
  "AI Regulation & Safety",
  "AI, Automation & Work",
  "Science, Space & Technology",
  "UN as Actor",
  "NATO as Actor",
  "China as Actor",
];

function poll(over: Record<string, unknown> = {}) {
  return {
    season: 2028,
    points: { "AI Regulation & Safety": 10, "UN as Actor": 4 },
    firstChoices: { "AI Regulation & Safety": 2 },
    total: 3,
    byFormat: { pf: { points: { "NATO as Actor": 5 }, firstChoices: { "NATO as Actor": 1 }, total: 1 } },
    myRanking: [],
    myFormat: null,
    signedIn: true,
    ...over,
  };
}

async function render(season = 2028) {
  return mount(createElement(NextSeasonPanel, { season }));
}

function areaButton(container: HTMLElement, name: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")).find((b) => b.textContent?.includes(name));
  if (!found) throw new Error(`no button for ${name}`);
  return found;
}

function submitButton(container: HTMLElement): HTMLButtonElement {
  return Array.from(container.querySelectorAll("button")).find((b) => /ranking$|Saving/.test(b.textContent ?? "")) as HTMLButtonElement;
}

async function choose(select: HTMLSelectElement, value: string) {
  await flush(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

beforeEach(() => {
  api.fetchTopicAreaPoll.mockReset();
  api.castTopicAreaVote.mockReset();
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("NextSeasonPanel loading", () => {
  it("shows a loading line, then the ballot count and the season it polls", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    const { container } = await render();
    expect(api.fetchTopicAreaPoll).toHaveBeenCalledWith(2028);
    expect(container.textContent).toContain("Next season · 2027–28");
    expect(container.textContent).toContain("3 ballots");
    expect(container.querySelector('[role="group"]')!.getAttribute("aria-label")).toBe("Topic area poll for 2027–28");
  });

  it("says ballot in the singular for a single vote", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll({ total: 1 }));
    expect((await render()).container.textContent).toContain("1 ballot");
    expect((await render()).container.textContent).not.toContain("1 ballots");
  });

  it("reports a failed load in place of the poll", async () => {
    api.fetchTopicAreaPoll.mockRejectedValue(new Error("Couldn't load the poll."));
    const { container } = await render();
    expect(container.textContent).toContain("Couldn't load the poll.");
    expect(container.querySelector('[role="group"]')).toBeNull();
  });

  it("ignores an answer that arrives after the panel is gone", async () => {
    let resolve!: (value: unknown) => void;
    api.fetchTopicAreaPoll.mockReturnValue(new Promise((r) => (resolve = r)));
    const view = await render();
    await view.unmount();
    await flush(() => resolve(poll()));
    expect(document.body.textContent).toBe("");
  });

  it("refetches when the season changes", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    const view = await render(2028);
    await view.rerender(createElement(NextSeasonPanel, { season: 2029 }));
    expect(api.fetchTopicAreaPoll).toHaveBeenLastCalledWith(2029);
  });
});

describe("NextSeasonPanel signed out", () => {
  it("invites signing in, disables voting and shows no ballot controls", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll({ signedIn: false }));
    const { container } = await render();
    expect(container.querySelector('a[href="/login"]')!.textContent).toBe("Sign in");
    expect(container.querySelector('select[aria-label="Your format"]')).toBeNull();
    expect(areaButton(container, AREAS[0]).disabled).toBe(true);
    expect(container.querySelector('select[aria-label="Results from"]')).not.toBeNull();
  });
});

describe("NextSeasonPanel ballot", () => {
  it("ranks areas in click order and takes one off on a second click", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    const { container } = await render();
    await click(areaButton(container, AREAS[3]));
    await click(areaButton(container, AREAS[0]));
    const ranking = Array.from(container.querySelectorAll('ol[aria-label="Your ranking"] li')).map((li) => li.textContent);
    expect(ranking[0]).toContain("UN as Actor");
    expect(ranking[1]).toContain("AI Regulation & Safety");
    expect(ranking[2]).toBe("3.—");
    expect(areaButton(container, AREAS[3]).querySelector('[aria-label="Your choice 1"]')).not.toBeNull();

    await click(areaButton(container, AREAS[3]));
    expect(areaButton(container, AREAS[3]).getAttribute("aria-pressed")).toBe("false");
    expect(areaButton(container, AREAS[0]).querySelector('[aria-label="Your choice 1"]')).not.toBeNull();
  });

  it(`stops at ${MAX_RANKED_CHOICES} choices and disables the rest with an explanation`, async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    const { container } = await render();
    for (const name of AREAS.slice(0, MAX_RANKED_CHOICES)) await click(areaButton(container, name));
    const extra = areaButton(container, AREAS[MAX_RANKED_CHOICES]);
    expect(extra.disabled).toBe(true);
    expect(extra.title).toContain(`ranked ${MAX_RANKED_CHOICES} areas`);
    await click(extra);
    expect(extra.getAttribute("aria-pressed")).toBe("false");
  });

  it("cannot be submitted without a ranking or a format", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    const { container } = await render();
    expect(submitButton(container).disabled).toBe(true);
    await click(areaButton(container, AREAS[0]));
    expect(submitButton(container).disabled).toBe(true);
    expect(submitButton(container).title).toBe("Choose your format first.");
    await choose(container.querySelector('select[aria-label="Your format"]')!, "pf");
    expect(submitButton(container).disabled).toBe(false);
    expect(submitButton(container).title).toBe("");
  });

  it("starts from the saved ballot and format, and offers an update only once it changes", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll({ myRanking: [AREAS[3]], myFormat: "ld" }));
    const { container } = await render();
    expect((container.querySelector('select[aria-label="Your format"]') as HTMLSelectElement).value).toBe("ld");
    expect(submitButton(container).textContent).toBe("Update ranking");
    expect(submitButton(container).disabled).toBe(true);
    await click(areaButton(container, AREAS[0]));
    expect(submitButton(container).disabled).toBe(false);
  });

  it("sends the ballot and replaces the poll with the tally it gets back", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    api.castTopicAreaVote.mockResolvedValue(poll({ total: 4, myRanking: [AREAS[0]], myFormat: "pf" }));
    const { container } = await render();
    await click(areaButton(container, AREAS[0]));
    await choose(container.querySelector('select[aria-label="Your format"]')!, "pf");
    await click(submitButton(container));
    expect(api.castTopicAreaVote).toHaveBeenCalledWith(2028, "pf", [AREAS[0]]);
    expect(container.textContent).toContain("4 ballots");
    expect(submitButton(container).textContent).toBe("Update ranking");
    expect(submitButton(container).disabled).toBe(true);
  });

  it("shows a save error as an alert and keeps the draft", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    api.castTopicAreaVote.mockRejectedValue(new Error("Voting is only open for next season."));
    const { container } = await render();
    await click(areaButton(container, AREAS[0]));
    await choose(container.querySelector('select[aria-label="Your format"]')!, "ld");
    await click(submitButton(container));
    expect(container.querySelector('[role="alert"]')!.textContent).toBe("Voting is only open for next season.");
    expect(areaButton(container, AREAS[0]).getAttribute("aria-pressed")).toBe("true");
    expect(submitButton(container).textContent).toBe("Submit ranking");
  });

  it("disables the controls while the vote is being saved", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    let resolve!: (value: unknown) => void;
    api.castTopicAreaVote.mockReturnValue(new Promise((r) => (resolve = r)));
    const { container } = await render();
    await click(areaButton(container, AREAS[0]));
    await choose(container.querySelector('select[aria-label="Your format"]')!, "pf");
    await click(submitButton(container));
    expect(submitButton(container).textContent).toBe("Saving…");
    expect(areaButton(container, AREAS[1]).disabled).toBe(true);
    await flush(() => resolve(poll({ myRanking: [AREAS[0]], myFormat: "pf" })));
    expect(areaButton(container, AREAS[1]).disabled).toBe(false);
  });
});

describe("NextSeasonPanel results", () => {
  it("switches the bars to one format's voters and says when that format has none", async () => {
    api.fetchTopicAreaPoll.mockResolvedValue(poll());
    const { container } = await render();
    const select = container.querySelector('select[aria-label="Results from"]') as HTMLSelectElement;
    expect(select.options[0].textContent).toBe("All voters (3)");
    expect(areaButton(container, AREAS[0]).textContent).toContain("10");

    await choose(select, "pf");
    expect(areaButton(container, AREAS[4]).textContent).toContain("5");
    expect(areaButton(container, AREAS[0]).textContent).not.toContain("10");

    await choose(select, "ndt");
    expect(container.textContent).toContain("No NDT ballots yet.");
  });
});
