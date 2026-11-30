/** @vitest-environment jsdom */
/**
 * @fileoverview The Topic Sign-ups panel in a browser: the active-topics list,
 * a topic's board for signed-out, guest and signed-in readers, and every write
 * (sign up, withdraw, squads, notes) against a mocked API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const searchParams = vi.hoisted(() => ({ current: new URLSearchParams() as URLSearchParams | null }));
vi.mock("next/navigation", () => ({ useSearchParams: () => searchParams.current }));

import { TopicSignupsPanel } from "../../src/topic-signups/ui/TopicSignupsPanel";
import type { TopicBoardResponse, TopicNote, TopicSignup, TopicSquad } from "../../src/topic-signups/types";
import { bodyText, button, change, cleanup, click, flush, jsonResponse, mockFetch, mount, submit } from "../helpers/panel-dom";

const BOARD_URL = /\/api\/topic-signups\?/;
const target = { text: "Society should go nuclear.", format: "LD", source: "2024-25 LD" };

const who = (id: string, name = id) => ({ id, name, imageUrl: null });

function signup(over: Partial<TopicSignup> & { id: string }): TopicSignup {
  return { person: who("p"), role: "debate", side: "aff", note: "", format: "LD", createdAt: 1, ...over };
}
function squad(over: Partial<TopicSquad> & { id: string }): TopicSquad {
  return {
    name: "Squad",
    about: "",
    creator: who("c"),
    members: [who("c", "Cleo")],
    joined: false,
    createdAt: 1,
    ...over,
  };
}
function note(over: Partial<TopicNote> & { id: string }): TopicNote {
  return { person: who("p", "Pat"), kind: "evidence", title: "", url: null, body: "", mine: false, createdAt: 1, ...over };
}
function board(over: Partial<TopicBoardResponse> = {}): TopicBoardResponse {
  return {
    topic: { key: "society should go nuclear", text: target.text, format: "LD", source: "2024-25 LD" },
    viewer: { ...who("me", "Me"), isGuest: false },
    mine: null,
    signups: [],
    squads: [],
    notes: [],
    ...over,
  };
}

const alertText = () => document.querySelector('[role="alert"]')?.textContent;
const choice = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((b) => b.textContent === label)!;
const input = (label: string) => document.querySelector(`[aria-label="${label}"]`) as HTMLInputElement | HTMLTextAreaElement;
const sectionOf = (title: string) =>
  [...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === title)!;

describe("TopicSignupsPanel: active topics", () => {
  beforeEach(() => {
    searchParams.current = new URLSearchParams();
  });
  afterEach(cleanup);

  it("lists the most active topics with their counts and links", async () => {
    mockFetch([
      {
        match: "/api/topic-signups",
        respond: {
          topics: [
            { topic: { key: "a", text: "Topic A", format: "PF", source: "2024" }, signups: 3, squads: 1, notes: 2, lastActive: 1 },
            { topic: { key: "b", text: "Topic B", format: null, source: null }, signups: 1, squads: 0, notes: 0, lastActive: 1 },
          ],
        },
      },
    ]);
    mount(<TopicSignupsPanel />);
    expect(bodyText()).toContain("Loading…");
    await flush();
    const links = [...document.querySelectorAll<HTMLAnchorElement>("li a")];
    expect(links.map((a) => a.textContent)).toEqual(["Topic A", "Topic B"]);
    const first = new URL(links[0]!.getAttribute("href")!, "http://x");
    expect(first.pathname).toBe("/practice/debates");
    expect(first.searchParams.get("section")).toBe("topics");
    expect(first.searchParams.get("topic")).toBe("Topic A");
    expect(first.searchParams.get("format")).toBe("PF");
    expect(first.searchParams.get("source")).toBe("2024");
    expect(new URL(links[1]!.getAttribute("href")!, "http://x").searchParams.has("format")).toBe(false);
    expect(bodyText()).toContain("PF · 3 signed up · 1 squads · 2 research notes");
    expect(bodyText()).toContain("1 signed up · 0 squads · 0 research notes");
  });

  it("explains an empty list, and shows a load error", async () => {
    mockFetch([{ match: "/api/topic-signups", respond: { topics: [] } }]);
    mount(<TopicSignupsPanel />);
    await flush();
    expect(bodyText()).toContain("No sign-ups yet. Pick a topic to be the first.");
    cleanup();

    mockFetch([{ match: "/api/topic-signups", status: 500, respond: { error: "Topics are down." } }]);
    mount(<TopicSignupsPanel />);
    await flush();
    expect(bodyText()).toContain("Topics are down.");
  });

  it("falls back to a generic error for a non-Error rejection", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject("offline")) as unknown as typeof fetch;
    mount(<TopicSignupsPanel />);
    await flush();
    expect(bodyText()).toContain("Couldn't load active topics.");
  });

  it("opens a board for any typed resolution", async () => {
    mockFetch([{ match: "/api/topic-signups", respond: { topics: [] } }]);
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    mount(<TopicSignupsPanel />);
    await flush();
    expect(button("Open").disabled).toBe(true);

    submit(document.querySelector("form")!);
    expect(assign).not.toHaveBeenCalled();

    change(document.querySelector('input[placeholder="Or type any resolution…"]')!, "  Resolved: Cats rule  ");
    expect(button("Open").disabled).toBe(false);
    submit(document.querySelector("form")!);
    expect(assign).toHaveBeenCalledTimes(1);
    const href = new URL(assign.mock.calls[0]![0] as string, "http://x");
    expect(href.pathname).toBe("/practice/debates");
    expect(href.searchParams.get("topic")).toBe("Resolved: Cats rule");
    vi.unstubAllGlobals();
  });

  it("links to the topic lists", async () => {
    mockFetch([{ match: "/api/topic-signups", respond: { topics: [] } }]);
    mount(<TopicSignupsPanel />);
    await flush();
    expect(document.querySelector('a[href="/practice/statistics"]')?.textContent).toBe("Browse every topic");
  });

  it("treats a missing search-params object as no topic", async () => {
    searchParams.current = null;
    mockFetch([{ match: "/api/topic-signups", respond: { topics: [] } }]);
    mount(<TopicSignupsPanel />);
    await flush();
    expect(bodyText()).toContain("Sign up to debate a topic");
  });

  it("opens a topic board from the URL when no target is given, and ignores the URL when given null", async () => {
    searchParams.current = new URLSearchParams({ topic: "Resolved: From the URL", format: "PF" });
    mockFetch([{ match: BOARD_URL, respond: board() }]);
    mount(<TopicSignupsPanel />);
    await flush();
    expect(document.querySelector("h2")?.textContent).toBe("Resolved: From the URL");
    expect(bodyText()).toContain("PF");
    cleanup();

    mockFetch([{ match: "/api/topic-signups", respond: { topics: [] } }]);
    mount(<TopicSignupsPanel target={null} />);
    await flush();
    expect(bodyText()).toContain("Active topics");
  });
});

describe("TopicSignupsPanel: a topic board", () => {
  afterEach(cleanup);

  const mountBoard = async (initial: TopicBoardResponse | Response, extra: Parameters<typeof mockFetch>[0] = []) => {
    const mocked = mockFetch([...extra, { method: "GET", match: BOARD_URL, respond: initial }]);
    mount(<TopicSignupsPanel target={target} />);
    await flush();
    return mocked;
  };

  it("heads the board with the topic, format, source and a Resolved prefix when missing", async () => {
    await mountBoard(board());
    expect(document.querySelector("header h2")?.textContent).toBe("Resolved: Society should go nuclear.");
    expect(document.querySelector("header")!.textContent).toContain("LD");
    expect(document.querySelector("header")!.textContent).toContain("2024-25 LD");
    expect(document.querySelector('header a[href="/practice/statistics"]')?.textContent).toBe("All topics");
    cleanup();

    mockFetch([{ match: BOARD_URL, respond: board() }]);
    mount(<TopicSignupsPanel target={{ text: "resolved: Already prefixed" }} />);
    await flush();
    expect(document.querySelector("header h2")?.textContent).toBe("resolved: Already prefixed");
  });

  it("sends the target on the query string", async () => {
    const { calls } = await mountBoard(board());
    const url = new URL(calls[0]!.url, "http://x");
    expect(url.searchParams.get("topic")).toBe(target.text);
    expect(url.searchParams.get("format")).toBe("LD");
  });

  it("prompts a signed-out reader to sign in, returning to the topic", async () => {
    await mountBoard(jsonResponse({}, 401) as unknown as Response);
    expect(bodyText()).toContain("Sign in to debate this topic");
    const href = document.querySelector<HTMLAnchorElement>('a[href^="/login"]')!.getAttribute("href")!;
    const callback = new URL(href, "http://x").searchParams.get("callbackURL")!;
    expect(new URL(callback, "http://x").searchParams.get("topic")).toBe(target.text);
  });

  it("shows a load error", async () => {
    await mountBoard(jsonResponse({ error: "Topic is locked." }, 403) as unknown as Response);
    expect(alertText()).toBe("Topic is locked.");
    cleanup();
    mockFetch([{ match: BOARD_URL, respond: () => Promise.reject("boom") }]);
    mount(<TopicSignupsPanel target={target} />);
    await flush();
    expect(alertText()).toBe("Couldn't load this topic.");
  });

  it("tells a guest they can read but not write, and disables the writes", async () => {
    await mountBoard(
      board({
        viewer: { ...who("g", "Guest"), isGuest: true },
        squads: [squad({ id: "s1", name: "Alpha" })],
        notes: [note({ id: "n1", body: "x" })],
      }),
    );
    expect(bodyText()).toContain("You're on a guest account");
    expect(button("Sign up").disabled).toBe(true);
    expect(button("Join squad").disabled).toBe(true);
    change(input("Squad name"), "New");
    expect(button("Start a squad").disabled).toBe(true);
    change(input("Title"), "Something");
    expect(button("Add to this topic").disabled).toBe(true);
  });

  it("signs up with the chosen role, side and note", async () => {
    const after = board({ mine: signup({ id: "s", person: who("me", "Me"), role: "debate", side: "neg", note: "Varsity" }) });
    const { calls } = await mountBoard(board(), [{ method: "POST", match: "/api/topic-signups", respond: after }]);
    expect(bodyText()).toContain("Sign up to debate this topic");
    expect(bodyText()).toContain("Nobody else has signed up yet");
    expect(choice("Debate it").getAttribute("aria-pressed")).toBe("true");
    expect(choice("Either side").getAttribute("aria-pressed")).toBe("true");
    expect(bodyText()).not.toContain("Withdraw");

    click(choice("Neg / Con"));
    expect(choice("Neg / Con").getAttribute("aria-pressed")).toBe("true");
    change(document.querySelector('input[placeholder^="e.g. Varsity"]')!, "Varsity");
    click(button("Sign up"));
    await flush();

    const post = calls.find((c) => c.method === "POST")!;
    expect(post.body).toMatchObject({
      topic: target.text,
      format: "LD",
      source: "2024-25 LD",
      action: "signup",
      role: "debate",
      side: "neg",
      note: "Varsity",
    });
    expect(bodyText()).toContain("You're signed up");
    expect(button("Update sign-up")).toBeTruthy();
  });

  it("hides the side choice for research-only sign-ups", async () => {
    await mountBoard(board());
    expect(document.querySelector('fieldset[aria-label="Side"]')).not.toBeNull();
    click(choice("Research only"));
    expect(document.querySelector('fieldset[aria-label="Side"]')).toBeNull();
  });

  it("prefills a returning member's sign-up and lets them withdraw", async () => {
    const mine = signup({ id: "m", person: who("me", "Me"), role: "research", side: "either", note: "Mornings" });
    const { calls } = await mountBoard(board({ mine }), [
      { method: "POST", match: "/api/topic-signups", respond: board({ mine: null }) },
    ]);
    expect(bodyText()).toContain("You're signed up");
    expect(choice("Research only").getAttribute("aria-pressed")).toBe("true");
    expect((document.querySelector('input[placeholder^="e.g. Varsity"]') as HTMLInputElement).value).toBe("Mornings");

    click(button("Withdraw"));
    await flush();
    expect(calls.find((c) => c.method === "POST")!.body).toMatchObject({ action: "withdraw" });
    expect(bodyText()).toContain("Sign up to debate this topic");
  });

  it("lists the other debaters with role, side and note", async () => {
    await mountBoard(
      board({
        signups: [
          signup({ id: "1", person: who("a", "Ann"), role: "debate", side: "aff", note: "Weekends" }),
          signup({ id: "2", person: who("b", "Ben"), role: "research", side: "neg" }),
        ],
      }),
    );
    const section = sectionOf("Find partners");
    expect(section.textContent).toContain("Ann");
    expect(section.textContent).toContain("Debate it · Aff / Pro");
    expect(section.textContent).toContain("Weekends");
    expect(section.textContent).toContain("Research only");
    expect(section.textContent).not.toContain("Research only · ");
    expect(section.textContent).not.toContain("Nobody else has signed up");
  });

  it("shows a write error without losing the board, then clears it on success", async () => {
    const responses = [jsonResponse({ error: "You're signing up too fast." }, 429), board({ mine: signup({ id: "m" }) })];
    await mountBoard(board(), [
      { method: "POST", match: "/api/topic-signups", respond: () => responses.shift() },
    ]);
    click(button("Sign up"));
    await flush();
    expect(alertText()).toBe("You're signing up too fast.");
    expect(bodyText()).toContain("Sign up to debate this topic");
    click(button("Sign up"));
    await flush();
    expect(alertText()).toBeUndefined();
    expect(bodyText()).toContain("You're signed up");
  });

  it("falls back to a generic message when a write rejects with a non-Error", async () => {
    await mountBoard(board());
    globalThis.fetch = vi.fn(() => Promise.reject("offline")) as unknown as typeof fetch;
    submit(document.querySelector("form")!);
    await flush();
    expect(alertText()).toBe("That didn't save. Try again.");
  });

  it("shows only the message, and no forms, when the first load fails", async () => {
    await mountBoard(jsonResponse({ error: "Nope" }, 500) as unknown as Response);
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(document.querySelector("form")).toBeNull();
  });

  describe("squads", () => {
    it("lists squads with member counts, joined state and a full squad", async () => {
      const members = Array.from({ length: 8 }, (_, i) => who(`m${i}`, `Member ${i}`));
      await mountBoard(
        board({
          squads: [
            squad({ id: "open", name: "Open Squad", about: "Studying util", members: [who("x", "Xavier"), who("y", "Yara")] }),
            squad({ id: "mine", name: "My Squad", joined: true }),
            squad({ id: "full", name: "Full Squad", members }),
          ],
        }),
      );
      const open = [...document.querySelectorAll("li")].find((li) => li.textContent?.includes("Open Squad"))!;
      expect(open.textContent).toContain("2/8");
      expect(open.textContent).toContain("Studying util");
      expect(open.textContent).toContain("Xavier, Yara");
      expect(button("Join squad", open).disabled).toBe(false);
      const mine = [...document.querySelectorAll("li")].find((li) => li.textContent?.includes("My Squad"))!;
      expect(button("Leave squad", mine).disabled).toBe(false);
      const full = [...document.querySelectorAll("li")].find((li) => li.textContent?.includes("Full Squad"))!;
      expect(button("Full", full).disabled).toBe(true);
      expect(bodyText()).not.toContain("No squads yet.");
    });

    it("joins and leaves a squad", async () => {
      const both = board({ squads: [squad({ id: "s1", name: "Alpha" }), squad({ id: "s2", name: "Beta", joined: true })] });
      const { calls } = await mountBoard(both, [{ method: "POST", match: "/api/topic-signups", respond: both }]);
      click(button("Join squad"));
      await flush();
      click(button("Leave squad"));
      await flush();
      expect(calls.filter((c) => c.method === "POST").map((c) => c.body)).toMatchObject([
        { action: "join-squad", squadId: "s1" },
        { action: "leave-squad", squadId: "s2" },
      ]);
    });

    it("starts a squad, clearing the form only when it was saved", async () => {
      const responses = [jsonResponse({ error: "Squad limit reached." }, 409), board({ squads: [squad({ id: "n", name: "Red" })] })];
      const { calls } = await mountBoard(board(), [
        { method: "POST", match: "/api/topic-signups", respond: () => responses.shift() },
      ]);
      expect(bodyText()).toContain("No squads yet.");
      expect(button("Start a squad").disabled).toBe(true);
      change(input("Squad name"), "Red");
      change(input("What the squad will research"), "Ethics");
      expect(button("Start a squad").disabled).toBe(false);

      submit(input("Squad name").closest("form")!);
      await flush();
      expect(alertText()).toBe("Squad limit reached.");
      expect(input("Squad name").value).toBe("Red");

      submit(input("Squad name").closest("form")!);
      await flush();
      expect(calls.filter((c) => c.method === "POST").map((c) => c.body)).toMatchObject([
        { action: "create-squad", name: "Red", about: "Ethics" },
        { action: "create-squad", name: "Red", about: "Ethics" },
      ]);
      expect(input("Squad name").value).toBe("");
      expect(input("What the squad will research").value).toBe("");
      expect(bodyText()).toContain("Red");
    });
  });

  describe("research notes", () => {
    it("says when nothing has been added and disables the form until there is content", async () => {
      await mountBoard(board());
      expect(bodyText()).toContain("Nothing added yet.");
      expect(button("Add to this topic").disabled).toBe(true);
      change(input("Details"), "  ");
      expect(button("Add to this topic").disabled).toBe(true);
      change(input("Link"), "https://x.example");
      expect(button("Add to this topic").disabled).toBe(false);
    });

    it("adds a note of the chosen kind and clears the form on success", async () => {
      const added = note({ id: "n1", kind: "question", title: "Why?", body: "Because", mine: true });
      const { calls } = await mountBoard(board(), [
        { method: "POST", match: "/api/topic-signups", respond: board({ notes: [added] }) },
      ]);
      click(choice("Question"));
      change(input("Title"), "Why?");
      change(input("Link"), "https://x.example/a");
      change(input("Details"), "Because");
      submit(input("Title").closest("form")!);
      await flush();

      expect(calls.find((c) => c.method === "POST")!.body).toMatchObject({
        action: "add-note",
        kind: "question",
        title: "Why?",
        url: "https://x.example/a",
        body: "Because",
      });
      expect(input("Title").value).toBe("");
      expect(input("Link").value).toBe("");
      expect(input("Details").value).toBe("");
      expect(bodyText()).not.toContain("Nothing added yet.");
    });

    it("sends a null link when none is typed, and keeps the draft when the save fails", async () => {
      const { calls } = await mountBoard(board(), [
        { method: "POST", match: "/api/topic-signups", status: 400, respond: { error: "Write something to add." } },
      ]);
      change(input("Title"), "Tagline");
      submit(input("Title").closest("form")!);
      await flush();
      expect((calls.find((c) => c.method === "POST")!.body as { url: unknown }).url).toBeNull();
      expect(alertText()).toBe("Write something to add.");
      expect(input("Title").value).toBe("Tagline");
    });

    it("lists notes newest first with kind, author, text and an external link; only mine can be deleted", async () => {
      const { calls } = await mountBoard(
        board({
          notes: [
            note({ id: "a", kind: "link", title: "Great read", url: "https://x.example/r", body: "line1\nline2", person: who("p", "Pat") }),
            note({ id: "b", kind: "argument", body: "My point", mine: true, person: who("me", "Me") }),
            note({ id: "c", kind: "evidence" }),
          ],
        }),
        [{ method: "POST", match: "/api/topic-signups", respond: board() }],
      );
      const items = [...document.querySelectorAll("ul.flex-col > li")];
      expect(items).toHaveLength(3);
      expect(items[0]!.textContent).toContain("Link");
      expect(items[0]!.textContent).toContain("Pat");
      expect(items[0]!.textContent).toContain("Great read");
      const link = items[0]!.querySelector("a")!;
      expect(link.getAttribute("href")).toBe("https://x.example/r");
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
      expect(link.getAttribute("rel")).toContain("nofollow");
      expect(items[0]!.querySelector('[aria-label="Delete"]')).toBeNull();
      expect(items[1]!.textContent).toContain("My point");
      expect(items[2]!.querySelector("p")).toBeNull();

      click(items[1]!.querySelector('[aria-label="Delete"]')!);
      await flush();
      expect(calls.find((c) => c.method === "POST")!.body).toMatchObject({ action: "delete-note", noteId: "b" });
    });
  });
});
