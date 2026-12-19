// @vitest-environment jsdom
/** @fileoverview Debate History: the `?debate=` deep link and the fallacy-hints summary. */
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { mount, type Mounted } from "./helpers/mount";

const client = vi.hoisted(() => ({
  listDebateHistory: vi.fn(),
  listDebateHistoryPage: vi.fn(),
  deleteDebateFromHistory: vi.fn(),
  getDebateFromHistory: vi.fn(),
}));
vi.mock("../src/client", () => ({
  // Most tests set the first page as a plain list (`listDebateHistory`);
  // the paging tests set `listDebateHistoryPage` directly.
  listDebateHistoryPage: async (...args: unknown[]) => {
    if (client.listDebateHistoryPage.getMockImplementation()) return client.listDebateHistoryPage(...args);
    return { debates: await client.listDebateHistory(...args) };
  },
  deleteDebateFromHistory: (...args: unknown[]) => client.deleteDebateFromHistory(...args),
  getDebateFromHistory: (...args: unknown[]) => client.getDebateFromHistory(...args),
}));

const { DebateHistory, appendOlderDebates } = await import("../src/ui/DebateHistory");

const record = (id: string, topic: string) => ({
  id,
  topic,
  botName: "Bot",
  outcome: "",
  createdAt: 1_700_000_000,
  history: [{ sender: "Bot", text: `opening for ${topic}` }],
});

let mounted: Mounted | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  client.listDebateHistoryPage.mockReset();
  client.getDebateFromHistory.mockReset();
});

describe("DebateHistory deep link", () => {
  it("expands only the linked round", async () => {
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs"), record("2", "Nukes")]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="2" />);
    const text = mounted.container.textContent ?? "";
    expect(text).toContain("opening for Nukes");
    expect(text).not.toContain("opening for Tariffs");
  });

  it("stays collapsed without a link", async () => {
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(mounted.container.textContent).not.toContain("opening for Tariffs");
  });

  const linkStatus = (m: Mounted) =>
    m.container.querySelector('[data-testid="debate-history-link-status"]')?.textContent ?? null;
  const settle = async () => {
    for (let i = 0; i < 20; i++) await act(async () => {});
  };

  const topicsOf = (m: Mounted) =>
    [...m.container.querySelectorAll("button[aria-expanded] p.font-medium")].map((p) => p.textContent);
  const lookupFails = () => client.getDebateFromHistory.mockRejectedValue(new Error("Couldn't look up the linked round"));

  it("asks for the linked round by id first and opens it at the end of the list, without paging", async () => {
    client.listDebateHistoryPage
      .mockResolvedValueOnce({ debates: [record("9", "Newest")], nextCursor: "c1" })
      .mockResolvedValueOnce({ debates: [record("8", "Middle"), record("7", "Linked")], nextCursor: "c2" });
    client.getDebateFromHistory.mockResolvedValue(record("7", "Linked"));
    mounted = await mount(<DebateHistory onBack={() => {}} apiBaseUrl="/api/x" initialExpandedId="7" />);
    await settle();
    expect(client.listDebateHistoryPage).toHaveBeenCalledTimes(1);
    expect(client.getDebateFromHistory).toHaveBeenCalledTimes(1);
    expect(client.getDebateFromHistory).toHaveBeenCalledWith("7", { baseUrl: "/api/x" });
    expect(linkStatus(mounted)).toBeNull();
    expect(mounted.container.textContent).toContain("opening for Linked");
    expect(mounted.container.textContent).not.toContain("opening for Newest");
    expect(topicsOf(mounted)).toEqual(["Newest", "Linked"]);

    // The page that holds it later puts it back in order, listed once.
    await act(async () => {
      (mounted!.container.querySelector('[data-testid="debate-history-load-older"] button') as HTMLButtonElement).click();
    });
    await settle();
    expect(topicsOf(mounted)).toEqual(["Newest", "Middle", "Linked"]);
    expect(client.getDebateFromHistory).toHaveBeenCalledTimes(1);
  });

  it("says it is looking while the lookup by id runs", async () => {
    client.listDebateHistoryPage.mockResolvedValueOnce({ debates: [record("9", "Newest")], nextCursor: "c1" });
    client.getDebateFromHistory.mockReturnValue(new Promise(() => {}));
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="7" />);
    await settle();
    expect(linkStatus(mounted)).toBe("Looking for the linked round in your older rounds…");
    expect(client.listDebateHistoryPage).toHaveBeenCalledTimes(1);
  });

  it("keeps a page's copy in place when the page lists the round before the lookup answers", async () => {
    client.listDebateHistoryPage
      .mockResolvedValueOnce({ debates: [record("9", "Newest")], nextCursor: "c1" })
      .mockResolvedValueOnce({ debates: [record("7", "Linked"), record("6", "Older")] });
    let answer: (value: unknown) => void = () => {};
    client.getDebateFromHistory.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="7" />);
    await settle();
    await act(async () => {
      (mounted!.container.querySelector('[data-testid="debate-history-load-older"] button') as HTMLButtonElement).click();
    });
    await settle();
    await act(async () => answer(record("7", "Linked")));
    await settle();
    expect(topicsOf(mounted)).toEqual(["Newest", "Linked", "Older"]);
    expect(linkStatus(mounted)).toBeNull();
  });

  it("says the linked round isn't in the account when the lookup by id finds nothing, without paging", async () => {
    client.listDebateHistoryPage.mockResolvedValueOnce({ debates: [record("9", "Newest")], nextCursor: "c1" });
    client.getDebateFromHistory.mockResolvedValue(null);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="7" />);
    await settle();
    expect(client.getDebateFromHistory).toHaveBeenCalledTimes(1);
    expect(client.listDebateHistoryPage).toHaveBeenCalledTimes(1);
    expect(linkStatus(mounted)).toBe("The linked round isn't in your account. It may have been removed.");
  });

  it("does not ask by id when the first page is every round", async () => {
    client.listDebateHistoryPage.mockResolvedValueOnce({ debates: [record("9", "Newest")] });
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="7" />);
    await settle();
    expect(client.getDebateFromHistory).not.toHaveBeenCalled();
    expect(linkStatus(mounted)).toBe("The linked round isn't in your account. It may have been removed.");
  });

  it("when the lookup fails, loads older pages on its own until the linked round turns up, then expands it", async () => {
    client.listDebateHistoryPage
      .mockResolvedValueOnce({ debates: [record("9", "Newest")], nextCursor: "c1" })
      .mockResolvedValueOnce({ debates: [record("8", "Middle")], nextCursor: "c2" })
      .mockResolvedValueOnce({ debates: [record("7", "Linked")], nextCursor: "c3" });
    lookupFails();
    mounted = await mount(<DebateHistory onBack={() => {}} apiBaseUrl="/api/x" initialExpandedId="7" />);
    await settle();
    expect(client.getDebateFromHistory).toHaveBeenCalledTimes(1);
    expect(client.listDebateHistoryPage.mock.calls).toEqual([
      [{}, { baseUrl: "/api/x" }],
      [{ cursor: "c1" }, { baseUrl: "/api/x" }],
      [{ cursor: "c2" }, { baseUrl: "/api/x" }],
    ]);
    expect(mounted.container.textContent).toContain("opening for Linked");
    expect(mounted.container.textContent).not.toContain("opening for Newest");
    expect(linkStatus(mounted)).toBeNull();
    // Pages the link search loaded aren't announced as manual loads.
    expect(mounted.container.querySelector('[data-testid="debate-history-removed"]')?.textContent).toBe("");
  });

  it("when the lookup fails, says the linked round isn't in the account once every page is loaded", async () => {
    client.listDebateHistoryPage
      .mockResolvedValueOnce({ debates: [record("9", "Newest")], nextCursor: "c1" })
      .mockResolvedValueOnce({ debates: [record("8", "Oldest")] });
    lookupFails();
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="7" />);
    await settle();
    expect(client.listDebateHistoryPage).toHaveBeenCalledTimes(2);
    expect(linkStatus(mounted)).toBe("The linked round isn't in your account. It may have been removed.");
  });

  it("does not fetch more when the linked round is on the first page", async () => {
    client.listDebateHistoryPage.mockResolvedValueOnce({ debates: [record("7", "Linked")], nextCursor: "c1" });
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="7" />);
    await settle();
    expect(client.listDebateHistoryPage).toHaveBeenCalledTimes(1);
    expect(client.getDebateFromHistory).not.toHaveBeenCalled();
    expect(linkStatus(mounted)).toBeNull();
  });

  it("when the lookup fails, stops after the page budget and leaves Load older rounds to the user", async () => {
    let page = 0;
    client.listDebateHistoryPage.mockImplementation(async () => {
      page += 1;
      return { debates: [record(`r${page}`, `Round ${page}`)], nextCursor: `c${page}` };
    });
    lookupFails();
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="7" />);
    await settle();
    // The first page plus DEBATE_LINK_MAX_OLDER_PAGES (10) older ones; asked by id only once.
    expect(client.listDebateHistoryPage).toHaveBeenCalledTimes(11);
    expect(client.getDebateFromHistory).toHaveBeenCalledTimes(1);
    expect(linkStatus(mounted)).toBe(
      "The linked round isn't in your newest 11 rounds. Use Load older rounds below to keep looking.",
    );
    expect(mounted.container.querySelector('[data-testid="debate-history-load-older"] button')).not.toBeNull();
  });

  it("when the lookup fails, stops on a failed page and says so", async () => {
    client.listDebateHistoryPage
      .mockResolvedValueOnce({ debates: [record("9", "Newest")], nextCursor: "c1" })
      .mockRejectedValueOnce(new Error("Failed to load debate history: out of date"));
    lookupFails();
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="7" />);
    await settle();
    expect(client.listDebateHistoryPage).toHaveBeenCalledTimes(2);
    expect(client.getDebateFromHistory).toHaveBeenCalledTimes(1);
    expect(linkStatus(mounted)).toBe(
      "Couldn't finish looking for the linked round. Use Load older rounds below to try again.",
    );
    expect(mounted.container.querySelector('[data-testid="debate-history-load-older"] [role="alert"]')?.textContent).toBe(
      "Failed to load debate history: out of date",
    );
  });
});

describe("DebateHistory fallacy hints summary", () => {
  const summary = (m: Mounted) => m.container.querySelector('[data-testid="fallacy-frequency-summary"]')

  it("counts the user's speeches only, across every loaded round", async () => {
    client.listDebateHistory.mockResolvedValue([
      {
        ...record("1", "Tariffs"),
        history: [
          { sender: "Bot", text: "You are a liar. They are biased." },
          { sender: "User", text: "Either we act or we fail.", phase: "Opening Statements" },
        ],
      },
      { ...record("2", "Nukes"), history: [{ sender: "User", text: "Deterrence holds." }] },
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(mounted.container.textContent).toContain("Fallacy hints across your speeches");
    const text = summary(mounted)?.textContent ?? "";
    expect(text).toContain("1 hint");
    expect(text).toContain("2 speeches");
    expect(text).toContain("Most common: False dichotomy");
    expect(text).toContain("Ad hominem: 0");
    expect(text).toContain("Tariffs — Opening Statements (1)");
  });

  it("explains when no round has a user speech yet", async () => {
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(summary(mounted)?.textContent).toContain("None of these rounds has a speech of yours yet");
  });

  it("is not shown with no debates or on a load error", async () => {
    client.listDebateHistory.mockResolvedValue([]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(mounted.container.textContent).not.toContain("Fallacy hints across your speeches");
    await mounted.unmount();

    client.listDebateHistory.mockRejectedValue(new Error("Not signed in"));
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(mounted.container.textContent).toContain("Not signed in");
    expect(mounted.container.textContent).not.toContain("Fallacy hints across your speeches");
  });
});

describe("DebateHistory saved Coach debrief", () => {
  const debriefOf = (m: Mounted) => m.container.querySelector('[data-testid="debate-history-debrief"]');

  it("shows an expanded round's saved debrief with its style", async () => {
    client.listDebateHistory.mockResolvedValue([
      { ...record("1", "Tariffs"), debrief: { personaId: "socratic", text: "Why did your link hold?", savedAt: 1 } },
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    const text = debriefOf(mounted)?.textContent ?? "";
    expect(text).toContain("Coach debrief");
    expect(text).toContain("Socratic coach");
    expect(text).toContain("Why did your link hold?");
  });

  it("shows no style badge for a Standard or unknown style", async () => {
    client.listDebateHistory.mockResolvedValue([
      { ...record("1", "Tariffs"), debrief: { personaId: "future-style", text: "Weigh earlier.", savedAt: 1 } },
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    expect(debriefOf(mounted)?.textContent).toBe("Coach debriefWeigh earlier.");
  });

  it("hides the debrief while the round is collapsed, and shows none for a round without one", async () => {
    client.listDebateHistory.mockResolvedValue([
      { ...record("1", "Tariffs"), debrief: { personaId: "standard", text: "Weigh earlier.", savedAt: 1 } },
      record("2", "Nukes"),
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="2" />);
    expect(debriefOf(mounted)).toBeNull();
    expect(mounted.container.textContent).not.toContain("Weigh earlier.");
  });
});

describe("DebateHistory Judge feedback style", () => {
  const styleOf = (m: Mounted) => m.container.querySelector('[data-testid="debate-history-judge-style"]');

  it("says which style an expanded round was judged in", async () => {
    client.listDebateHistory.mockResolvedValue([{ ...record("1", "Tariffs"), judgeFeedbackStyle: "devils-advocate" }]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    expect(styleOf(mounted)?.textContent).toBe("Judged in the Devil's Advocate feedback style");
  });

  it("names an unknown stored style as Standard, and shows nothing for a round without one or while collapsed", async () => {
    client.listDebateHistory.mockResolvedValue([
      { ...record("1", "Tariffs"), judgeFeedbackStyle: "future-style" },
      record("2", "Nukes"),
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    expect(styleOf(mounted)?.textContent).toBe("Judged in the Standard feedback style");
    await mounted.unmount();

    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="2" />);
    expect(styleOf(mounted)).toBeNull();
  });
});

describe("DebateHistory saved round plan", () => {
  const view = (m: Mounted) => m.container.querySelector('[data-testid="round-plan-view"]')

  it("shows the arguments each side chose on an expanded round", async () => {
    client.listDebateHistory.mockResolvedValue([
      {
        ...record("1", "Tariffs"),
        botName: "Yoda",
        plan: {
          evidence: "without",
          affPlan: "Single payer.",
          userArguments: [{ title: "Uninsured Deaths advantage", kind: "advantage" }],
          botArguments: [],
        },
      },
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    const section = view(mounted);
    expect(section?.getAttribute("aria-label")).toBe("Arguments chosen");
    const text = section?.textContent ?? "";
    expect(text).toContain("Round without evidence · Aff plan: Single payer.");
    expect(text).toContain("Uninsured Deaths advantage");
    expect(text).toContain("Yoda's arguments");
    expect(text).toContain("Free choice.");
  });

  it("shows nothing for a round without a saved plan, or while collapsed", async () => {
    client.listDebateHistory.mockResolvedValue([
      record("1", "Tariffs"),
      { ...record("2", "Nukes"), plan: { evidence: "with", userArguments: [], botArguments: [] } },
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    expect(view(mounted)).toBeNull();
  });
});

describe("DebateHistory search and result filter", () => {
  const verdict = (winner: string) => JSON.stringify({ verdict: { winner, reason: "" } });
  const rows = () => [
    { ...record("1", "Tariffs on steel"), botName: "Kant", outcome: verdict("User") },
    { ...record("2", "Nuclear deterrence"), botName: "Machiavelli", outcome: verdict("Bot") },
    { ...record("3", "Tariffs on cars"), botName: "Socrates", outcome: "User conceded" },
  ];
  const topics = (m: Mounted) =>
    [...m.container.querySelectorAll("button[aria-expanded] p.font-medium")].map((p) => p.textContent);
  const count = (m: Mounted) => m.container.querySelector('[data-testid="debate-history-count"]')?.textContent;

  async function typeQuery(m: Mounted, value: string) {
    const input = m.container.querySelector('input[type="search"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function pickResult(m: Mounted, value: string) {
    const select = m.container.querySelector("select") as HTMLSelectElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(select, value);
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  it("shows the round count and the record", async () => {
    client.listDebateHistory.mockResolvedValue(rows());
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(count(mounted)).toBe("3 rounds · Record: 1–1 · 1 conceded");
    expect(topics(mounted)).toEqual(["Tariffs on steel", "Nuclear deterrence", "Tariffs on cars"]);
  });

  it("searches by topic or opponent and says how many match", async () => {
    client.listDebateHistory.mockResolvedValue(rows());
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    await typeQuery(mounted, "tariffs");
    expect(topics(mounted)).toEqual(["Tariffs on steel", "Tariffs on cars"]);
    expect(count(mounted)).toContain("2 of 3 rounds");
    await typeQuery(mounted, "machiavelli");
    expect(topics(mounted)).toEqual(["Nuclear deterrence"]);
  });

  it("filters by result, explains an empty match and clears both", async () => {
    client.listDebateHistory.mockResolvedValue(rows());
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    await pickResult(mounted, "conceded");
    expect(topics(mounted)).toEqual(["Tariffs on cars"]);

    await typeQuery(mounted, "nuclear");
    expect(topics(mounted)).toEqual([]);
    expect(mounted.container.textContent).toContain("No rounds match these filters.");
    expect(mounted.container.textContent).not.toContain("Fallacy hints across your speeches");

    const clear = [...mounted.container.querySelectorAll("button")].find((b) => b.textContent === "Clear")!;
    await act(async () => clear.click());
    expect(topics(mounted)).toHaveLength(3);
    expect((mounted.container.querySelector('input[type="search"]') as HTMLInputElement).value).toBe("");
    expect((mounted.container.querySelector("select") as HTMLSelectElement).value).toBe("all");
  });

  it("hides the filters when there are no rounds", async () => {
    client.listDebateHistory.mockResolvedValue([]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(mounted.container.querySelector('[data-testid="debate-history-filters"]')).toBeNull();
  });
});

describe("DebateHistory remove from account", () => {
  const buttonNamed = (m: Mounted, text: string) =>
    [...m.container.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement | undefined;
  const topics = (m: Mounted) =>
    [...m.container.querySelectorAll("button[aria-expanded] p.font-medium")].map((p) => p.textContent);

  afterEach(() => client.deleteDebateFromHistory.mockReset());

  it("is offered only on an expanded round", async () => {
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs"), record("2", "Nukes")]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="2" />);
    const removers = mounted.container.querySelectorAll('[data-testid="debate-history-remove"]');
    expect(removers).toHaveLength(1);
    expect(buttonNamed(mounted, "Remove from account")?.getAttribute("aria-label")).toBe(
      "Remove “Nukes” from your account",
    );
  });

  it("asks first, and Cancel keeps the round without calling the server", async () => {
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    await act(async () => buttonNamed(mounted!, "Remove from account")!.click());
    expect(mounted.container.textContent).toContain("Remove this round from your account? This can't be undone.");
    await act(async () => buttonNamed(mounted!, "Cancel")!.click());
    expect(client.deleteDebateFromHistory).not.toHaveBeenCalled();
    expect(buttonNamed(mounted, "Remove from account")).toBeDefined();
    expect(topics(mounted)).toEqual(["Tariffs"]);
  });

  it("removes a confirmed round from the list, the count and the record", async () => {
    const won = JSON.stringify({ verdict: { winner: "User", reason: "" } });
    client.listDebateHistory.mockResolvedValue([{ ...record("1", "Tariffs"), outcome: won }, record("2", "Nukes")]);
    let finish: () => void = () => {};
    client.deleteDebateFromHistory.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    mounted = await mount(<DebateHistory onBack={() => {}} apiBaseUrl="/x" initialExpandedId="1" />);
    await act(async () => buttonNamed(mounted!, "Remove from account")!.click());
    await act(async () => buttonNamed(mounted!, "Remove")!.click());

    const busy = buttonNamed(mounted, "Removing…");
    expect(busy?.disabled).toBe(true);
    expect(buttonNamed(mounted, "Cancel")?.disabled).toBe(true);
    expect(client.deleteDebateFromHistory).toHaveBeenCalledWith("1", { baseUrl: "/x" });

    await act(async () => finish());
    expect(topics(mounted)).toEqual(["Nukes"]);
    const count = mounted.container.querySelector('[data-testid="debate-history-count"]')?.textContent;
    expect(count).toBe("1 round");
    expect(mounted.container.querySelector('[data-testid="debate-history-removed"]')?.textContent).toBe(
      "Removed “Tariffs” from your account.",
    );
  });

  it("says why a removal failed and keeps the round", async () => {
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
    client.deleteDebateFromHistory
      .mockRejectedValueOnce(new Error("Couldn't remove this round: This round is no longer in your account."))
      .mockResolvedValueOnce(undefined);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    await act(async () => buttonNamed(mounted!, "Remove from account")!.click());
    await act(async () => buttonNamed(mounted!, "Remove")!.click());

    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toBe(
      "Couldn't remove this round: This round is no longer in your account.",
    );
    expect(topics(mounted)).toEqual(["Tariffs"]);

    // Trying again clears the message and, this time, removes the round.
    await act(async () => buttonNamed(mounted!, "Remove from account")!.click());
    await act(async () => buttonNamed(mounted!, "Remove")!.click());
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
    expect(topics(mounted)).toEqual([]);
  });
});

describe("DebateHistory download", () => {
  const buttonNamed = (m: Mounted, text: string) =>
    [...m.container.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement | undefined;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  afterEach(() => {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    vi.restoreAllMocks();
  });

  it("saves the expanded round as a Markdown file and announces it", async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:round";
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(`${this.download} ${this.href}`);
    });
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);

    const download = buttonNamed(mounted, "Download");
    expect(download?.getAttribute("aria-label")).toBe("Download “Tariffs” as a Markdown file");
    await act(async () => download!.click());

    expect(downloads).toEqual(["practice-round-2023-11-14-tariffs.md blob:round"]);
    expect(blobs).toHaveLength(1);
    expect(blobs[0].type).toContain("text/markdown");
    const text = await blobs[0].text();
    expect(text).toContain("# Tariffs");
    expect(text).toContain("**Bot:** opening for Tariffs");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:round");
    expect(mounted.container.querySelector('[data-testid="debate-history-removed"]')?.textContent).toBe(
      "Downloaded “Tariffs”.",
    );
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
  });

  it("says so when the browser can't save the file", async () => {
    URL.createObjectURL = vi.fn(() => {
      throw new Error("blocked");
    }) as typeof URL.createObjectURL;
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
    mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" />);
    await act(async () => buttonNamed(mounted!, "Download")!.click());
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain("couldn't save the file");
  });

  it("is only offered on an expanded round", async () => {
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(buttonNamed(mounted, "Download")).toBeUndefined();
  });

  describe("every round shown", () => {
    const downloadAll = (m: Mounted) =>
      m.container.querySelector('[data-testid="debate-history-download-all"]') as HTMLButtonElement | null;
    const search = (m: Mounted) =>
      m.container.querySelector('input[type="search"]') as HTMLInputElement;

    function captureDownloads() {
      const blobs: Blob[] = [];
      URL.createObjectURL = vi.fn((blob: Blob) => {
        blobs.push(blob);
        return "blob:rounds";
      }) as typeof URL.createObjectURL;
      URL.revokeObjectURL = vi.fn();
      const names: string[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
      return { blobs, names };
    }

    it("saves every listed round as one file without expanding any", async () => {
      const { blobs, names } = captureDownloads();
      vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 10, 29, 12));
      client.listDebateHistory.mockResolvedValue([record("1", "Tariffs"), record("2", "Nukes")]);
      mounted = await mount(<DebateHistory onBack={() => {}} />);

      const button = downloadAll(mounted);
      expect(button?.textContent).toBe("Download 2 rounds");
      expect(button?.getAttribute("aria-label")).toBe("Download 2 rounds as one Markdown file");
      await act(async () => button!.click());

      expect(names).toEqual(["practice-rounds-2026-11-29.md"]);
      const text = await blobs[0].text();
      expect(text).toContain("# Practice vs AI rounds");
      expect(text).toContain("## Tariffs");
      expect(text).toContain("## Nukes");
      expect(mounted.container.querySelector('[data-testid="debate-history-removed"]')?.textContent).toBe(
        "Downloaded 2 rounds.",
      );
    });

    it("follows the search: only the matching rounds are saved, and the file says so", async () => {
      const { blobs } = captureDownloads();
      client.listDebateHistory.mockResolvedValue([record("1", "Tariffs"), record("2", "Nukes")]);
      mounted = await mount(<DebateHistory onBack={() => {}} />);
      const input = search(mounted);
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        setter.call(input, "nukes");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });

      const button = downloadAll(mounted);
      expect(button?.textContent).toBe("Download 1 round");
      expect(button?.getAttribute("aria-label")).toBe("Download the 1 round shown as one Markdown file");
      await act(async () => button!.click());
      const text = await blobs[0].text();
      expect(text).toContain("## Nukes");
      expect(text).not.toContain("Tariffs");
      expect(text).toContain("- **Rounds:** 1 of 2 rounds");
      expect(text).toContain("Search: “nukes”");
    });

    it("is disabled when no round matches", async () => {
      client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
      mounted = await mount(<DebateHistory onBack={() => {}} />);
      const input = search(mounted);
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        setter.call(input, "zzz");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(downloadAll(mounted)?.disabled).toBe(true);
      expect(downloadAll(mounted)?.textContent).toBe("Download 0 rounds");
    });

    it("says so when the browser can't save the file", async () => {
      URL.createObjectURL = vi.fn(() => {
        throw new Error("blocked");
      }) as typeof URL.createObjectURL;
      client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
      mounted = await mount(<DebateHistory onBack={() => {}} />);
      await act(async () => downloadAll(mounted!)!.click());
      expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain("couldn't save the file");
    });

    it("is not offered before any round is saved", async () => {
      client.listDebateHistory.mockResolvedValue([]);
      mounted = await mount(<DebateHistory onBack={() => {}} />);
      expect(downloadAll(mounted)).toBeNull();
    });
  });
});

describe("DebateHistory older rounds", () => {
  const loadOlder = (m: Mounted) =>
    m.container.querySelector('[data-testid="debate-history-load-older"] button') as HTMLButtonElement | null;
  const topics = (m: Mounted) =>
    [...m.container.querySelectorAll("button[aria-expanded] p.font-medium")].map((p) => p.textContent);
  const count = (m: Mounted) => m.container.querySelector('[data-testid="debate-history-count"]')?.textContent;
  const click = async (button: HTMLButtonElement | null) => {
    await act(async () => {
      button?.click();
    });
  };

  it("offers no Load older rounds button when the account has nothing older", async () => {
    client.listDebateHistoryPage.mockResolvedValue({ debates: [record("1", "Tariffs")] });
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(loadOlder(mounted)).toBeNull();
    expect(count(mounted)).toBe("1 round");
  });

  it("adds the next page under the list, then stops at the last page", async () => {
    client.listDebateHistoryPage
      .mockResolvedValueOnce({ debates: [record("3", "Newest")], nextCursor: "c1" })
      .mockResolvedValueOnce({ debates: [record("2", "Middle")], nextCursor: "c2" })
      .mockResolvedValueOnce({ debates: [record("1", "Oldest")] });
    mounted = await mount(<DebateHistory onBack={() => {}} apiBaseUrl="/api/x" />);
    expect(client.listDebateHistoryPage).toHaveBeenLastCalledWith({}, { baseUrl: "/api/x" });
    expect(count(mounted)).toBe("1 round loaded");
    expect(loadOlder(mounted)?.getAttribute("aria-label")).toBe("Load up to 50 older rounds");

    await click(loadOlder(mounted));
    expect(client.listDebateHistoryPage).toHaveBeenLastCalledWith({ cursor: "c1" }, { baseUrl: "/api/x" });
    expect(topics(mounted)).toEqual(["Newest", "Middle"]);
    expect(mounted.container.querySelector('[data-testid="debate-history-removed"]')?.textContent).toBe(
      "Loaded 1 round more.",
    );

    await click(loadOlder(mounted));
    expect(client.listDebateHistoryPage).toHaveBeenLastCalledWith({ cursor: "c2" }, { baseUrl: "/api/x" });
    expect(topics(mounted)).toEqual(["Newest", "Middle", "Oldest"]);
    expect(loadOlder(mounted)).toBeNull();
    expect(count(mounted)).toBe("3 rounds");
  });

  it("says why an older page failed and keeps the button to try again", async () => {
    client.listDebateHistoryPage
      .mockResolvedValueOnce({ debates: [record("2", "Newest")], nextCursor: "c1" })
      .mockRejectedValueOnce(new Error("Failed to load debate history: out of date"));
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    await click(loadOlder(mounted));
    expect(mounted.container.querySelector('[data-testid="debate-history-load-older"] [role="alert"]')?.textContent).toBe(
      "Failed to load debate history: out of date",
    );
    expect(loadOlder(mounted)?.disabled).toBe(false);
    expect(topics(mounted)).toEqual(["Newest"]);
  });

  it("does not say 'No debates yet' when the loaded rounds were removed but older ones remain", async () => {
    client.listDebateHistoryPage.mockResolvedValue({ debates: [], nextCursor: "c1" });
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(mounted.container.textContent).not.toContain("No debates yet");
    expect(loadOlder(mounted)).not.toBeNull();
  });

  it("appendOlderDebates moves a round added out of order to its page's place", () => {
    const merged = appendOlderDebates([record("9", "A"), record("2", "Linked")] as never, [
      record("5", "B"),
      record("2", "Linked"),
    ] as never);
    expect(merged.map((d) => d.id)).toEqual(["9", "5", "2"]);
  });

  it("appendOlderDebates skips a round already listed", () => {
    const merged = appendOlderDebates([record("2", "A"), record("1", "B")] as never, [
      record("1", "B"),
      record("0", "C"),
    ] as never);
    expect(merged.map((d) => d.id)).toEqual(["2", "1", "0"]);
  });
});

describe("DebateHistory progress panel", () => {
  const verdict = (winner: string) => JSON.stringify({ verdict: { winner, reason: "" } });
  const panel = (m: Mounted) => m.container.querySelector('[data-testid="debate-history-progress"]');

  it("shows the win rate per opponent level for finished rounds", async () => {
    client.listDebateHistory.mockResolvedValue([
      { ...record("1", "Tariffs"), botLevel: "Hard", outcome: verdict("User") },
      { ...record("2", "Nukes"), botLevel: "Easy", outcome: verdict("Bot") },
      { ...record("3", "UBI"), botLevel: "Hard", outcome: verdict("Bot") },
      { ...record("4", "Space"), botLevel: "Hard", outcome: "" },
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    const text = panel(mounted)?.textContent ?? "";
    expect(text).toContain("Your progress");
    expect(text).toContain("33% wins over 3 finished rounds.");
    const rows = [...(panel(mounted)?.querySelectorAll("tbody tr") ?? [])].map((row) => row.textContent);
    expect(rows).toEqual(["Easy0–10%", "Hard1–150%"]);
    // Only two windows of two or more rounds produce a recent form.
    expect(mounted.container.querySelector('[data-testid="debate-history-progress-form"]')).toBeNull();
  });

  it("shows argument length per phase, yours beside the opponent's", async () => {
    client.listDebateHistory.mockResolvedValue([
      {
        ...record("1", "Tariffs"),
        history: [
          { sender: "User", text: "one two three four", phase: "Opening Statements" },
          { sender: "Bot", text: "one two", phase: "Opening Statements" },
          { sender: "User", text: "one two", phase: "Closing Statements" },
        ],
      },
    ]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    // No round has finished, but the speeches still show.
    expect(panel(mounted)?.textContent).not.toContain("finished");
    const table = mounted.container.querySelector('[data-testid="debate-history-progress-lengths"]');
    const rows = [...(table?.querySelectorAll("tbody tr") ?? [])].map((row) => row.textContent);
    expect(rows).toEqual(["Opening Statements4 words (1 speech)2 words", "Closing Statements2 words (1 speech)—"]);
  });

  it("is hidden while no round has finished", async () => {
    client.listDebateHistory.mockResolvedValue([record("1", "Tariffs")]);
    mounted = await mount(<DebateHistory onBack={() => {}} />);
    expect(panel(mounted)).toBeNull();
  });
});
