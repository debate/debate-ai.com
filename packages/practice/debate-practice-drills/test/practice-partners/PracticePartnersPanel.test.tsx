/** @vitest-environment jsdom */
/**
 * @fileoverview The Practice Partners board end to end against a mocked API:
 * load states, profile editing, challenge grouping and actions, judge seats,
 * the coaching board and hash-anchor scrolling.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  judgeLinkTarget,
  JUDGE_ANCHOR,
  PROFILE_ANCHOR,
  PracticePartnersPanel,
} from "../../src/practice-partners/ui/PracticePartnersPanel";
import type { PracticeBoardResponse } from "../../src/practice-partners/types";
import { bodyText, button, change, cleanup, click, flush, jsonResponse, mockFetch, mount, submit } from "../helpers/panel-dom";
import { ME, anonymousMatch, board, challenge, person, profile } from "../helpers/practice-partners-fixtures";

const BOARD_URL = /\/api\/practice-partners$/;

/** A board route whose payload the test can swap between reads. */
function boardRoutes(current: { value: PracticeBoardResponse | Response }, extra: Parameters<typeof mockFetch>[0] = []) {
  return mockFetch([
    ...extra,
    { method: "GET", match: BOARD_URL, respond: () => current.value },
  ]);
}

const sectionOf = (title: string) =>
  [...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === title)!;
const cardOf = (text: string) => [...document.querySelectorAll("li")].find((li) => li.textContent?.includes(text))!;

describe("judgeLinkTarget", () => {
  it("sends judge volunteers to the open seats and everyone else to the profile", () => {
    expect(judgeLinkTarget(true)).toBe(JUDGE_ANCHOR);
    expect(judgeLinkTarget(false)).toBe(PROFILE_ANCHOR);
  });
});

describe("PracticePartnersPanel", () => {
  let scrolled: string[];
  beforeEach(() => {
    scrolled = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    window.location.hash = "";
  });
  afterEach(() => {
    cleanup();
    window.location.hash = "";
  });

  it("shows a loading state, then a sign-in prompt when signed out", async () => {
    mockFetch([{ match: BOARD_URL, respond: jsonResponse({ error: "no" }, 401) }]);
    mount(<PracticePartnersPanel className="custom" />);
    expect(bodyText()).toContain("Loading practice partners…");
    await flush();
    expect(bodyText()).toContain("to get matched with a practice partner");
    expect(document.querySelector('a[href="/login"]')?.textContent).toBe("Sign in");
  });

  it("shows the error with a retry that reloads", async () => {
    const current = { value: jsonResponse({ error: "Board exploded." }, 500) as PracticeBoardResponse | Response };
    const { calls } = boardRoutes(current);
    mount(<PracticePartnersPanel />);
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Board exploded.");

    current.value = board();
    click(button("Try again"));
    await flush();
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(bodyText()).toContain("Your practice profile");
  });

  it("falls back to a generic message for a non-Error failure", async () => {
    mockFetch([{ match: BOARD_URL, respond: () => new Response("", { status: 500 }) }]);
    mount(<PracticePartnersPanel />);
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Could not load the practice board.");
  });

  it("keeps the board and shows a banner when a refresh fails after it was loaded", async () => {
    const waiting = challenge({ id: "wait", topic: "Waiting topic" });
    const current = { value: board({ challenges: [waiting] }) as PracticeBoardResponse | Response };
    boardRoutes(current, [{ method: "PATCH", match: "/challenges/wait", respond: waiting }]);
    mount(<PracticePartnersPanel />);
    await flush();

    current.value = jsonResponse({ error: "Refresh failed." }, 500) as unknown as Response;
    click(button("Accept"));
    await flush();
    expect(document.querySelector("#practice-profile")).not.toBeNull();
    expect(bodyText()).toContain("Waiting topic");
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Refresh failed.");

    current.value = board({ challenges: [waiting] });
    click(button("Accept"));
    await flush();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("uses a generic message when the request itself rejects with a non-Error", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject("offline")) as unknown as typeof fetch;
    mount(<PracticePartnersPanel />);
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Could not load the practice board.");
  });

  it("asks a new member to fill in a profile and saves it, then shows the summary", async () => {
    const current = { value: board({ profile: null }) as PracticeBoardResponse | Response };
    const saved = profile({ asCompetitor: true, formats: ["pf"], level: "varsity", availability: "weeknights" });
    const { calls } = boardRoutes(current, [
      {
        method: "PUT",
        match: "/profile",
        respond: (call: { body: unknown }) => {
          current.value = board({ profile: saved });
          return call.body;
        },
      },
    ]);
    mount(<PracticePartnersPanel />);
    await flush();
    expect(bodyText()).toContain("Volunteer as a debater, a judge or a coach");
    expect(bodyText()).toContain("Save your practice profile above first");
    expect(bodyText()).toContain("Nothing yet. Find a match below");
    expect(document.querySelector("button svg.lucide-pencil")).toBeNull();

    click(document.querySelector('[role="switch"]')!);
    click([...document.querySelectorAll('[role="group"][aria-label="Formats"] button')][0]!);
    submit(document.querySelector("form")!);
    await flush();

    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toMatchObject({ asCompetitor: true, formats: ["pf"] });
    expect(document.querySelector("form")).toBeNull();
    const text = bodyText();
    expect(text).toContain("Open to challenges");
    expect(text).toContain("Public Forum · Varsity · Moderate · Any style");
    expect(text).toContain("Available: weeknights");
  });

  it("surfaces a profile-save failure inside the form", async () => {
    const current = { value: board({ profile: null }) as PracticeBoardResponse | Response };
    boardRoutes(current, [{ method: "PUT", match: "/profile", status: 400, respond: { error: "Pick at least one format." } }]);
    mount(<PracticePartnersPanel />);
    await flush();
    submit(document.querySelector("form")!);
    await flush();
    expect(document.querySelector("form [role=alert]")?.textContent).toBe("Pick at least one format.");
  });

  it("summarises roles and coaching details, and lets the member edit then cancel", async () => {
    const current = {
      value: board({
        profile: profile({
          asCompetitor: false,
          asJudge: true,
          asCoach: true,
          seeksCoach: true,
          coachingDetails: "Zoom on Sundays",
          formats: [],
          styles: ["critiques", "theory"],
          speed: "fast",
          level: "coach",
        }),
      }) as PracticeBoardResponse | Response,
    };
    boardRoutes(current);
    mount(<PracticePartnersPanel />);
    await flush();
    const text = bodyText();
    for (const role of ["Volunteering to judge", "Volunteering to coach", "Team needs a coach"]) expect(text).toContain(role);
    expect(text).not.toContain("Open to challenges ");
    expect(text).toContain("Any format · Coach / alum · Fast / spreading · Critiques, Theory & T");
    expect(text).toContain("Coaching details: Zoom on Sundays");
    expect(text).toContain("Switch on “Open to challenges” in your profile");

    click(button("Edit"));
    expect(document.querySelector("form")).not.toBeNull();
    expect((document.querySelector("#practice-level") as HTMLSelectElement).value).toBe("coach");
    click(button("Cancel"));
    expect(document.querySelector("form")).toBeNull();
    expect(bodyText()).toContain("Volunteering to judge");
  });

  it("says a hidden profile is not matching, judging or coaching", async () => {
    boardRoutes({ value: board({ profile: profile({ asCompetitor: false }) }) });
    mount(<PracticePartnersPanel />);
    await flush();
    expect(bodyText()).toContain("Not matching, judging or coaching");
    expect(bodyText()).not.toContain("Available:");
    expect(bodyText()).not.toContain("Coaching details:");
  });

  it("groups challenges: waiting on you, upcoming by time, sent and closed", async () => {
    const closed = (n: number) =>
      challenge({ id: `closed-${n}`, status: "declined", challenger: ME, opponent: person(`x${n}`, `Closed Opp ${n}`), topic: `Closed topic ${n}` });
    const current = {
      value: board({
        challenges: [
          challenge({ id: "wait", topic: "Waiting topic" }),
          challenge({ id: "later", status: "accepted", challenger: ME, opponent: person("bob", "Bob"), topic: "Later topic", proposedAt: 2_000_000_000 }),
          challenge({ id: "untimed", status: "accepted", challenger: ME, opponent: person("cy", "Cy"), topic: "Untimed topic" }),
          challenge({ id: "soon", status: "accepted", challenger: person("dee", "Dee"), opponent: ME, topic: "Soon topic", proposedAt: 1_900_000_000 }),
          challenge({ id: "sent", challenger: ME, opponent: person("eve", "Eve"), topic: "Sent topic" }),
          closed(1),
          closed(2),
          closed(3),
          closed(4),
          closed(5),
          closed(6),
        ],
      }) as PracticeBoardResponse | Response,
    };
    boardRoutes(current);
    mount(<PracticePartnersPanel />);
    await flush();

    const headings = [...document.querySelectorAll("h3")].map((h) => h.textContent);
    expect(headings.slice(0, 3)).toEqual(["Waiting on you1", "Upcoming rounds3", "Sent1"]);
    const titles = [...document.querySelectorAll("li p.text-sm.font-medium")].map((p) => p.textContent);
    expect(titles.slice(0, 5)).toEqual([
      "Alice challenged you",
      "Dee challenged you",
      "You challenged Bob",
      "You challenged Cy",
      "You challenged Eve",
    ]);
    expect(bodyText()).not.toContain("Nothing yet");
    expect(bodyText()).not.toContain("Closed topic");

    click(button(/Show closed challenges \(6\)/));
    expect(button(/Hide closed challenges/).getAttribute("aria-expanded")).toBe("true");
    expect(bodyText()).toContain("Closed topic 1");
    expect(bodyText()).toContain("Closed topic 5");
    expect(bodyText()).not.toContain("Closed topic 6");
    click(button(/Hide closed challenges/));
    expect(bodyText()).not.toContain("Closed topic 1");
  });

  it("answers a challenge and then reloads the board", async () => {
    const waiting = challenge({ id: "wait", topic: "Waiting topic" });
    const current = { value: board({ challenges: [waiting] }) as PracticeBoardResponse | Response };
    const { calls } = boardRoutes(current, [
      {
        method: "PATCH",
        match: "/challenges/wait",
        respond: () => {
          current.value = board({ challenges: [{ ...waiting, status: "accepted" }] });
          return { ...waiting, status: "accepted" };
        },
      },
    ]);
    mount(<PracticePartnersPanel />);
    await flush();
    click(button("Accept"));
    await flush();

    expect(calls.find((c) => c.method === "PATCH")!.body).toEqual({ action: "accept" });
    expect(document.querySelector("h3")?.textContent).toBe("Upcoming rounds1");
    expect(bodyText()).toContain("practice-wait");
  });

  it("keeps the card and shows an error when an action is refused", async () => {
    const current = { value: board({ challenges: [challenge({ id: "wait" })] }) as PracticeBoardResponse | Response };
    boardRoutes(current, [{ method: "PATCH", match: "/challenges/wait", status: 409, respond: { error: "Already answered." } }]);
    mount(<PracticePartnersPanel />);
    await flush();
    click(button("Decline"));
    await flush();
    expect(cardOf("Alice challenged you").querySelector('[role="alert"]')?.textContent).toBe("Already answered.");
    expect(button("Decline").disabled).toBe(false);
  });

  it("lists rounds needing a judge only for judge volunteers, and picking one up reloads", async () => {
    const open = challenge({
      id: "open",
      status: "accepted",
      challenger: person("alice", "Alice"),
      opponent: person("bob", "Bob"),
      topic: "Open seat topic",
    });
    const current = { value: board({ profile: profile({ asJudge: true }), openToJudge: [open] }) as PracticeBoardResponse | Response };
    const { calls } = boardRoutes(current, [
      { method: "PATCH", match: "/challenges/open", respond: open },
    ]);
    mount(<PracticePartnersPanel />);
    await flush();
    const section = sectionOf("Rounds needing a judge");
    expect(section.textContent).toContain("Alice vs Bob");
    expect(section.textContent).toContain("No judge yet");
    click(button("Judge this round", section));
    await flush();
    expect(calls.find((c) => c.method === "PATCH")!.body).toEqual({ action: "volunteer-judge" });
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
  });

  it("tells a judge volunteer when every round has a judge, and hides the block from others", async () => {
    const current = { value: board({ profile: profile({ asJudge: true }) }) as PracticeBoardResponse | Response };
    boardRoutes(current);
    mount(<PracticePartnersPanel />);
    await flush();
    expect(sectionOf("Rounds needing a judge").textContent).toContain("Every accepted round has a judge right now.");
    cleanup();

    boardRoutes({ value: board() });
    mount(<PracticePartnersPanel />);
    await flush();
    expect(document.querySelector("#judge")).toBeNull();
  });

  it("renders the coaching board, marking the viewer's own listing", async () => {
    const listing = (id: string, name: string, over = {}) => ({
      person: person(id, name),
      formats: ["pf" as const],
      level: "college" as const,
      availability: "mornings",
      details: "Reach me by email",
      updatedAt: 1,
      ...over,
    });
    boardRoutes({
      value: board({
        profile: profile({ asCoach: true, coachingDetails: "x" }),
        coaching: {
          coaches: [
            listing("me", "Me Myself"),
            listing("c2", "Casey Coach", { person: person("c2", "Casey Coach", "https://img.example/c.png"), formats: [], availability: "", details: "" }),
          ],
          teams: [listing("t1", "Team Rocket", { level: "jv" })],
        },
      }),
    });
    mount(<PracticePartnersPanel />);
    await flush();
    const coaching = sectionOf("Online coaching");
    expect(coaching.textContent).not.toContain("Switch on “Volunteer to coach”");
    expect(coaching.textContent).toContain("Volunteer coaches2");
    expect(coaching.textContent).toContain("Teams that need a coach1");
    expect(cardOf("Me Myself").textContent).toContain("You");
    expect(cardOf("Me Myself").textContent).toContain("Public Forum · College");
    expect(cardOf("Me Myself").textContent).toContain("Available: mornings");
    expect(cardOf("Me Myself").textContent).toContain("Reach me by email");
    expect(cardOf("Me Myself").querySelector("span[aria-hidden]")?.textContent).toBe("M");
    expect(cardOf("Casey Coach").querySelector("img")?.getAttribute("src")).toBe("https://img.example/c.png");
    expect(cardOf("Casey Coach").textContent).toContain("Any format · College");
    expect(cardOf("Casey Coach").textContent).not.toContain("Available:");
    expect(cardOf("Casey Coach").textContent).not.toContain("You");
    expect(cardOf("Team Rocket").textContent).toContain("JV");
  });

  it("explains the empty coaching board and how to get listed", async () => {
    boardRoutes({ value: board({ coaching: undefined as never }) });
    mount(<PracticePartnersPanel />);
    await flush();
    const text = sectionOf("Online coaching").textContent!;
    expect(text).toContain("Switch on “Volunteer to coach”");
    expect(text).toContain("No volunteer coaches yet.");
    expect(text).toContain("No teams are looking for a coach right now.");
  });

  it("finds a match and sends a request through to the challenges endpoint", async () => {
    const current = { value: board() as PracticeBoardResponse | Response };
    const sentChallenge = challenge({ id: "new", challenger: ME, opponent: person("anonymous", "Your practice match"), topic: "Resolved: Z" });
    const { calls } = boardRoutes(current, [
      { method: "POST", match: "/match", respond: { match: anonymousMatch({ token: "abc" }) } },
      {
        method: "POST",
        match: "/challenges",
        status: 201,
        respond: () => {
          current.value = board({ challenges: [sentChallenge] });
          return sentChallenge;
        },
      },
    ]);
    mount(<PracticePartnersPanel />);
    await flush();
    click(button("Find me a match"));
    await flush();
    click(button("Send request"));
    change(document.querySelector("#challenge-match-topic")!, "Resolved: Z");
    submit(document.querySelector('form[aria-label^="Send a practice request"]')!);
    await flush();

    const post = calls.find((c) => c.url.endsWith("/challenges"))!;
    expect(post.body).toMatchObject({ matchToken: "abc", topic: "Resolved: Z", format: "pf" });
    expect(bodyText()).toContain("You challenged your practice match");
    expect(document.querySelector('[role="status"]')?.textContent).toContain("Request sent");
  });

  describe("hash anchors", () => {
    it("scrolls to the open judge seats for a judge volunteer", async () => {
      window.location.hash = "#judge";
      boardRoutes({ value: board({ profile: profile({ asJudge: true }) }) });
      mount(<PracticePartnersPanel />);
      await flush();
      expect(scrolled).toEqual(["judge"]);
    });

    it("scrolls to the profile when the member is not yet volunteering to judge", async () => {
      window.location.hash = "#judge";
      boardRoutes({ value: board() });
      mount(<PracticePartnersPanel />);
      await flush();
      expect(scrolled).toEqual(["practice-profile"]);
    });

    it("scrolls to the coaching board for #coaching", async () => {
      window.location.hash = "#coaching";
      boardRoutes({ value: board() });
      mount(<PracticePartnersPanel />);
      await flush();
      expect(scrolled).toEqual(["coaching"]);
    });

    it("does not scroll without a matching hash", async () => {
      window.location.hash = "#other";
      boardRoutes({ value: board() });
      mount(<PracticePartnersPanel />);
      await flush();
      expect(scrolled).toEqual([]);
    });
  });
});
