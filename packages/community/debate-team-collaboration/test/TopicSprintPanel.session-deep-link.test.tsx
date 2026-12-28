// @vitest-environment jsdom
/**
 * @fileoverview `?sprintSession=` deep links on the Topic Sprint panel's
 * Scheduled sessions — the link Settings → More saved work → Topic sprints →
 * Manage puts on each saved session. The named session is outlined, marked
 * `aria-current` and scrolled into view once; a session under another topic
 * asks the host to switch topic, a past one opens the past list, and an id
 * that isn't on this device shows a note once the account merge has finished.
 */
import { createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SPRINT_SESSIONS_PAGE_HREF,
  SPRINT_SESSION_LINK_PARAM,
  buildSprintSessionOpenHref,
} from "../src/state/sprintSessions";
import type { SprintSession } from "../src/lib/team-collaboration-mode";
import { click, flush, mount, type Mounted } from "./helpers/mount";

/** What the account answers: `null` signed out, a list signed in, or a promise still in flight. */
const account = vi.hoisted(() => ({ list: null as SprintSession[] | null | Promise<SprintSession[] | null> }));
vi.mock("../src/lib/sprint-sessions-client", () => ({
  listSavedSprintSessions: async () => {
    const sessions = await account.list;
    return sessions && { sessions, accountId: "alex" };
  },
  saveSprintSessionToAccount: async () => {},
  deleteSavedSprintSessionFromAccount: async () => {},
}));

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

const session = (id: string, topic: string, title: string, scheduledDayKey: string): SprintSession => ({
  id,
  topic,
  title,
  scheduledDayKey,
  createdAt: 1,
});

let view: Mounted | null = null;
const scrolled: Element[] = [];
const switched: string[] = [];

/** Seeds local sessions, then mounts the panel; `host` gives it a topic it can switch, as the research hub does. */
async function open(local: SprintSession[], linkedSessionId: string | null, opts: { host?: boolean; topic?: string } = {}) {
  localStorage.setItem("sprintSessions", JSON.stringify(local));
  const { TopicSprintPanel } = await import("../src/panels/TopicSprintPanel");
  const initialTopic = opts.topic ?? "Tariffs";
  function Host() {
    const [topic, setTopic] = useState(initialTopic);
    return createElement(TopicSprintPanel, {
      topic,
      now: NOW,
      quests: [],
      contributions: [],
      assignments: [],
      contributors: [],
      notes: [],
      linkedSessionId,
      onShowTopic: (next: string) => {
        switched.push(next);
        setTopic(next);
      },
    });
  }
  view = await mount(
    opts.host === false
      ? createElement(TopicSprintPanel, {
          topic: initialTopic,
          now: NOW,
          quests: [],
          contributions: [],
          assignments: [],
          contributors: [],
          notes: [],
          linkedSessionId,
        })
      : createElement(Host),
  );
  await flush(async () => {});
  return view.container;
}

const current = () => view!.container.querySelectorAll('[aria-current="true"]');
const row = (id: string) => view!.container.querySelector(`[data-sprint-session-id="${id}"]`);
const note = () =>
  Array.from(view!.container.querySelectorAll('[role="status"]')).find((el) => el.textContent?.includes("session"));

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  account.list = null;
  scrolled.length = 0;
  switched.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("buildSprintSessionOpenHref", () => {
  it("links to the research Sprint tab with the session id encoded", () => {
    expect(SPRINT_SESSIONS_PAGE_HREF).toBe("/research?section=sprint");
    expect(SPRINT_SESSION_LINK_PARAM).toBe("sprintSession");
    expect(buildSprintSessionOpenHref("session-1")).toBe("/research?section=sprint&sprintSession=session-1");
    const href = buildSprintSessionOpenHref("neg prep & co/1?#");
    expect(new URL(href, "https://x.test").searchParams.get(SPRINT_SESSION_LINK_PARAM)).toBe("neg prep & co/1?#");
  });
});

describe("TopicSprintPanel ?sprintSession= deep link", () => {
  it("outlines, marks and scrolls to an upcoming session once", async () => {
    await open([session("s-1", "Tariffs", "Neg prep", "2026-01-20"), session("s-2", "Tariffs", "Aff blocks", "2026-01-22")], "s-1");
    expect(current()).toHaveLength(1);
    expect(row("s-1")!.getAttribute("aria-current")).toBe("true");
    expect(row("s-1")!.className).toContain("ring-2");
    expect(row("s-2")!.getAttribute("aria-current")).toBeNull();
    expect(scrolled).toEqual([row("s-1")]);
    await flush(async () => {});
    expect(scrolled).toHaveLength(1);
    expect(note()).toBeUndefined();
  });

  it("opens the past sessions for a past session, and they can be hidden again", async () => {
    await open([session("s-old", "Tariffs", "Last week's prep", "2026-01-05")], " s-old ");
    expect(view!.container.textContent).toContain("Hide past sessions (1)");
    expect(row("s-old")!.getAttribute("aria-current")).toBe("true");
    expect(scrolled).toEqual([row("s-old")]);
    const toggle = Array.from(view!.container.querySelectorAll("button")).find((b) => b.textContent?.includes("past sessions"))!;
    await click(toggle);
    expect(row("s-old")).toBeNull();
    expect(view!.container.textContent).toContain("Show past sessions (1)");
  });

  it("asks the host to switch to the session's topic once, then lands on it", async () => {
    await open([session("s-ai", "AI", "AI aff blocks", "2026-01-20")], "s-ai");
    expect(switched).toEqual(["AI"]);
    expect(row("s-ai")!.getAttribute("aria-current")).toBe("true");
    expect(scrolled).toEqual([row("s-ai")]);
    expect(note()).toBeUndefined();
  });

  it("names the session's topic when the host can't switch it", async () => {
    await open([session("s-ai", "AI", "AI aff blocks", "2026-01-20")], "s-ai", { host: false });
    expect(row("s-ai")).toBeNull();
    expect(note()?.textContent).toContain("“AI”");
  });

  it("lands on a session that only arrives with the account merge", async () => {
    account.list = [session("s-acct", "Tariffs", "Synced prep", "2026-01-21")];
    await open([], "s-acct");
    await flush(async () => {});
    expect(row("s-acct")!.getAttribute("aria-current")).toBe("true");
    expect(scrolled).toEqual([row("s-acct")]);
    expect(note()).toBeUndefined();
  });

  it("says a session isn't on this device only once the merge has finished", async () => {
    let finish: (value: SprintSession[] | null) => void = () => {};
    account.list = new Promise((resolve) => {
      finish = resolve;
    });
    await open([session("s-1", "Tariffs", "Neg prep", "2026-01-20")], "gone");
    expect(note()).toBeUndefined();
    await flush(async () => finish([]));
    expect(note()?.textContent).toContain("isn't on this device");
    expect(current()).toHaveLength(0);
  });

  it("changes nothing for a blank or missing id", async () => {
    await open([session("s-1", "Tariffs", "Neg prep", "2026-01-20")], "   ");
    expect(current()).toHaveLength(0);
    expect(note()).toBeUndefined();
    expect(scrolled).toHaveLength(0);
    await view!.unmount();
    vi.resetModules();
    await open([session("s-1", "Tariffs", "Neg prep", "2026-01-20")], null);
    expect(current()).toHaveLength(0);
    expect(switched).toEqual([]);
  });
});
