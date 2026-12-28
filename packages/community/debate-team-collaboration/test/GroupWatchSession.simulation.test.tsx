// @vitest-environment jsdom
/**
 * @fileoverview Group watch session page, simulated end to end with mock data.
 *
 * An in-memory `/api/group-watch-sessions` server stands in for the Worker:
 * it keeps one session, its members and its discussion thread, and applies
 * join / start / playback / end / message calls the way the real routes do.
 * The page is mounted as the host and as a follower against that server,
 * with fake timers driving the 1s poll, so a test can play a whole lesson:
 * the host starts it, plays and pauses, a teammate joins and talks, and the
 * host ends it.
 *
 * The YouTube iframe is replaced by a fake `contentWindow` that records
 * every JS-API command the page posts (`playVideo`, `seekTo`, …), and host
 * player updates arrive as real `infoDelivery` window messages whose `source`
 * is that fake window and whose `origin` is YouTube's — the only messages the
 * page trusts.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { GroupWatchMember, GroupWatchMessage, GroupWatchSessionView } from "../src/lib/group-watch";
import { GROUP_LESSONS_PAGE_HREF, GROUP_WATCH_POLL_MS } from "../src/lib/group-watch";
import { YOUTUBE_EMBED_ORIGIN } from "../src/lib/youtube-watch-sync";
import { GroupWatchSessionPage } from "../src/panels/GroupWatchSession";
import { button } from "./helpers/dom";
import { flush, mount, type, type Mounted } from "./helpers/mount";

const SESSION_ID = "gw-1";
const VIDEO = "dQw4w9WgXcQ";
const T0 = Date.UTC(2026, 11, 21, 16, 0, 0);

interface ServerCall {
  method: string;
  path: string;
  query: string;
  body: Record<string, unknown> | null;
}

interface MockServer {
  session: GroupWatchSessionView;
  members: GroupWatchMember[];
  messages: GroupWatchMessage[];
  calls: ServerCall[];
  /** When set, `POST join` waits on this promise (to observe the loading state). */
  holdJoin: Promise<void> | null;
  /** Status + error to answer for a route key like `POST start`; cleared after use unless `sticky`. */
  failures: Map<string, { status: number; error?: string; sticky?: boolean; raw?: string }>;
}

let server: MockServer;
let view: Mounted | null = null;
let commands: Array<{ func: string; args: unknown[] }> = [];
let listening = 0;
/** Target origins the page posted to the player with. */
let targetOrigins: string[] = [];
/** Stands in for the YouTube iframe's `contentWindow`. */
let fakeWindow: { postMessage: (raw: string, targetOrigin: string) => void };
const originalContentWindow = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");

const text = () => view?.container.textContent ?? "";
const iframe = () => view?.container.querySelector("iframe") ?? null;
const messageInput = () => view?.container.querySelector<HTMLInputElement>('input[aria-label="Discussion message"]');

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

function baseSession(overrides: Partial<GroupWatchSessionView> = {}): GroupWatchSessionView {
  return {
    id: SESSION_ID,
    hostUserId: "host",
    hostName: "Coach Rivera",
    organizationId: "team-1",
    title: "Thursday film study",
    videoId: VIDEO,
    videoTitle: "TOC finals 2026",
    videoKind: "round",
    status: "live",
    scheduledDate: null,
    scheduledTime: null,
    playing: false,
    positionSeconds: 0,
    playbackUpdatedAt: T0,
    createdAt: T0,
    updatedAt: T0,
    isHost: true,
    joinCode: "ABC234",
    ...overrides,
  };
}

/** Builds the in-memory server and installs it as `fetch`. */
function startServer(session: GroupWatchSessionView, viewer: GroupWatchMember) {
  server = { session, members: [], messages: [], calls: [], failures: new Map(), holdJoin: null };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = new URL(String(input), "https://debate-ai.com");
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      server.calls.push({ method, path: url.pathname, query: url.search, body });
      const rest = url.pathname.replace(`/api/group-watch-sessions/${SESSION_ID}`, "").replace(/^\//, "");
      const key = `${method} ${rest || "session"}`;
      const failure = server.failures.get(key);
      if (failure) {
        if (!failure.sticky) server.failures.delete(key);
        if (failure.raw !== undefined) return new Response(failure.raw, { status: failure.status });
        return json(failure.error ? { error: failure.error } : {}, failure.status);
      }
      const now = Date.now();
      const snapshot = () => ({ session: { ...server.session }, members: [...server.members] });
      switch (key) {
        case "POST join":
          if (server.holdJoin) await server.holdJoin;
          if (!server.members.some((member) => member.userId === viewer.userId)) server.members.push(viewer);
          return json(snapshot());
        case "GET session":
          return json(snapshot());
        case "GET messages":
          return json({ messages: [...server.messages] });
        case "POST messages": {
          const message: GroupWatchMessage = {
            id: server.messages.length + 1,
            sessionId: SESSION_ID,
            userId: viewer.userId,
            displayName: viewer.displayName,
            body: String(body?.body ?? "").trim(),
            createdAt: now,
          };
          server.messages.push(message);
          return json({ message });
        }
        case "POST start":
          server.session = { ...server.session, status: "live", playbackUpdatedAt: now, updatedAt: now };
          return json({ session: { ...server.session } });
        case "POST end":
          server.session = { ...server.session, status: "ended", playing: false, updatedAt: now };
          return json({ session: { ...server.session } });
        case "PATCH playback":
          if (server.session.status !== "live") return json({ error: "Start the session before playing." }, 409);
          server.session = {
            ...server.session,
            playing: Boolean(body?.playing),
            positionSeconds: Number(body?.positionSeconds ?? 0),
            playbackUpdatedAt: now,
            updatedAt: now,
          };
          return json({ session: { ...server.session } });
        default:
          return json({ error: `Unexpected ${key}` }, 404);
      }
    }),
  );
}

/** Calls the page made, as `METHOD /suffix`. */
function callKeys(): string[] {
  return server.calls.map((call) => `${call.method} ${call.path.replace(`/api/group-watch-sessions/${SESSION_ID}`, "") || "/"}`);
}

/** A teammate joins and posts, directly on the server (another browser). */
function teammateSays(member: GroupWatchMember, body: string) {
  if (!server.members.some((m) => m.userId === member.userId)) server.members.push(member);
  server.messages.push({
    id: server.messages.length + 1,
    sessionId: SESSION_ID,
    userId: member.userId,
    displayName: member.displayName,
    body,
    createdAt: Date.now(),
  });
}

/**
 * Dispatch a window `message` as if `source` posted it from `origin`. jsdom's
 * `MessageEvent` only takes a real window as `source`, so it is set on the
 * event afterwards.
 */
function postWindowMessage(data: unknown, from: { source?: unknown; origin?: string } = {}) {
  const event = new MessageEvent("message", { data, origin: from.origin ?? "" });
  Object.defineProperty(event, "source", { value: from.source ?? null });
  window.dispatchEvent(event);
}

function infoDelivery(info: { currentTime?: number; playerState?: number }) {
  return JSON.stringify({ event: "infoDelivery", info });
}

/** The local YouTube player reports its time / state, as the real iframe would. */
async function playerReports(info: { currentTime?: number; playerState?: number }) {
  await flush(() => {
    postWindowMessage(infoDelivery(info), { source: fakeWindow, origin: YOUTUBE_EMBED_ORIGIN });
  });
}

/** Advance the poll clock; each step lets fetches and state updates settle. */
async function poll(times = 1) {
  for (let i = 0; i < times; i++) {
    await flush(async () => {
      await vi.advanceTimersByTimeAsync(GROUP_WATCH_POLL_MS);
    });
  }
}

async function open(props: { sessionId?: string; joinCode?: string } = {}) {
  view = await mount(createElement(GroupWatchSessionPage, { sessionId: props.sessionId ?? SESSION_ID, joinCode: props.joinCode }));
  // Boot runs join → get → messages; let each await resolve.
  for (let i = 0; i < 4; i++) await flush(async () => {});
}

async function click(target: Element) {
  await flush(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  for (let i = 0; i < 3; i++) await flush(async () => {});
}

const HOST: GroupWatchMember = { userId: "host", displayName: "Coach Rivera", joinedAt: T0 };
const FOLLOWER: GroupWatchMember = { userId: "sam", displayName: "Sam", joinedAt: T0 };
const TEAMMATE: GroupWatchMember = { userId: "ava", displayName: "Ava", joinedAt: T0 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(T0);
  commands = [];
  listening = 0;
  targetOrigins = [];
  fakeWindow = {
    postMessage: (raw: string, targetOrigin: string) => {
      targetOrigins.push(targetOrigin);
      const message = JSON.parse(raw) as { event: string; func?: string; args?: unknown[] };
      if (message.event === "listening") listening += 1;
      else commands.push({ func: message.func ?? "", args: message.args ?? [] });
    },
  };
  Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", { configurable: true, get: () => fakeWindow });
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (originalContentWindow) Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", originalContentWindow);
});

describe("GroupWatchSessionPage — opening a session", () => {
  it("shows a loading line until the session arrives", async () => {
    startServer(baseSession(), HOST);
    let release = () => {};
    server.holdJoin = new Promise<void>((resolve) => {
      release = resolve;
    });
    view = await mount(createElement(GroupWatchSessionPage, { sessionId: SESSION_ID }));
    expect(text()).toContain("Opening the group lesson");
    release();
    for (let i = 0; i < 4; i++) await flush(async () => {});
    expect(text()).toContain("Thursday film study");
  });

  it("shows the server's error and a way back when the viewer cannot join", async () => {
    startServer(baseSession(), FOLLOWER);
    server.failures.set("POST join", { status: 403, error: "Ask the host for the join code." });
    await open();
    expect(text()).toContain("Ask the host for the join code.");
    const back = view?.container.querySelector("a");
    expect(back?.getAttribute("href")).toBe(GROUP_LESSONS_PAGE_HREF);
    expect(iframe()).toBeNull();
  });

  it("falls back to a generic error when the server sends no JSON", async () => {
    startServer(baseSession(), FOLLOWER);
    server.failures.set("POST join", { status: 500, raw: "<html>oops</html>" });
    await open();
    expect(text()).toContain("The group watch request failed.");
  });

  it("opens the session from Try again after the server was busy", async () => {
    startServer(baseSession(), FOLLOWER);
    server.failures.set("POST join", { status: 503, error: "The server is busy. Try again in a few seconds." });
    await open();
    expect(text()).toContain("The server is busy.");
    await click(button(view!.container, "Try again"));
    await flush(async () => {});
    expect(text()).toContain("Thursday film study");
    expect(text()).not.toContain("The server is busy.");
  });

  it("offers no retry for an answer that would not change", async () => {
    startServer(baseSession(), FOLLOWER);
    server.failures.set("POST join", { status: 401, error: "Sign in to watch with your team." });
    await open();
    expect(text()).toContain("Sign in to watch with your team.");
    expect(text()).not.toContain("Try again");
  });

  it("does not call an unloaded discussion empty, and clears the notice on the next poll", async () => {
    startServer(baseSession(), FOLLOWER);
    server.messages.push({ id: 1, sessionId: SESSION_ID, userId: "ava", displayName: "Ava", body: "Watch the turn", createdAt: T0 });
    server.failures.set("GET messages", { status: 503, error: "The server is busy." });
    await open();
    expect(text()).toContain("The server is busy.");
    expect(text()).not.toContain("No messages yet");
    await poll();
    expect(text()).toContain("Watch the turn");
    expect(text()).not.toContain("The server is busy.");
  });

  it("passes the join code on join, session and message reads", async () => {
    startServer(baseSession({ isHost: false }), FOLLOWER);
    await open({ joinCode: "ABC 234" });
    const join = server.calls.find((call) => call.path.endsWith("/join"));
    expect(join?.body).toEqual({ code: "ABC 234" });
    const reads = server.calls.filter((call) => call.method === "GET");
    expect(reads.length).toBeGreaterThanOrEqual(2);
    for (const read of reads) expect(read.query).toBe("?code=ABC%20234");
  });

  it("joins without a code body when none was given and lists who is watching", async () => {
    startServer(baseSession(), HOST);
    await open();
    expect(server.calls[0]).toMatchObject({ method: "POST", body: {} });
    expect(callKeys().slice(0, 3)).toEqual(["POST /join", "GET /", "GET /messages"]);
    expect(text()).toContain("Thursday film study");
    expect(text()).toContain("TOC finals 2026 · round · live");
    expect(text()).toContain("Watching: Coach Rivera");
    expect(text()).toContain("No messages yet");
    expect(text()).toContain("join code ABC234");
  });
});

describe("GroupWatchSessionPage — host simulation", () => {
  it("starts a planned session, then the player appears with host controls", async () => {
    startServer(baseSession({ status: "scheduled", scheduledDate: "2026-12-24", scheduledTime: "16:30" }), HOST);
    await open();
    expect(text()).toContain("This session is planned for 2026-12-24 at 16:30.");
    expect(iframe()).toBeNull();

    await click(button(view!.container, "Start watching together"));
    expect(server.session.status).toBe("live");
    const frame = iframe();
    expect(frame).not.toBeNull();
    const src = new URL(frame!.getAttribute("src")!);
    expect(src.pathname).toBe(`/embed/${VIDEO}`);
    expect(src.searchParams.get("controls")).toBe("1");
    expect(src.searchParams.get("origin")).toBe(window.location.origin);
    expect(listening).toBeGreaterThan(0);
    expect(text()).toContain("Play for the team");
  });

  it("shows why a start failed and keeps the planned card", async () => {
    startServer(baseSession({ status: "scheduled" }), HOST);
    await open();
    server.failures.set("POST start", { status: 503, error: "Busy — try again in a moment." });
    await click(button(view!.container, "Start watching together"));
    expect(text()).toContain("Busy — try again in a moment.");
    expect(text()).toContain("This session is planned.");
    expect(server.session.status).toBe("scheduled");
  });

  it("plays and pauses for the team and publishes where the host player is", async () => {
    startServer(baseSession(), HOST);
    await open();
    await playerReports({ currentTime: 42, playerState: 2 });

    await click(button(view!.container, "Play for the team"));
    expect(commands.map((c) => c.func)).toContain("playVideo");
    expect(server.session).toMatchObject({ playing: true, positionSeconds: 42 });

    await playerReports({ currentTime: 50 });
    await click(button(view!.container, "Pause for the team"));
    expect(commands.map((c) => c.func)).toContain("pauseVideo");
    expect(server.session).toMatchObject({ playing: false, positionSeconds: 50 });
  });

  it("keeps publishing the host's playback on every poll tick", async () => {
    startServer(baseSession(), HOST);
    await open();
    await playerReports({ currentTime: 10, playerState: 1 });
    await poll();
    expect(server.session).toMatchObject({ playing: true, positionSeconds: 10 });
    await playerReports({ currentTime: 12.5 });
    await poll();
    expect(server.session.positionSeconds).toBe(12.5);
    await playerReports({ currentTime: 13, playerState: 2 });
    await poll();
    expect(server.session).toMatchObject({ playing: false, positionSeconds: 13 });
    // The host never seeks itself to the server's copy.
    expect(commands.some((c) => c.func === "seekTo")).toBe(false);
  });

  it("ignores window messages that are not YouTube player updates", async () => {
    startServer(baseSession(), HOST);
    await open();
    await flush(() => {
      postWindowMessage("not json", { source: fakeWindow, origin: YOUTUBE_EMBED_ORIGIN });
      postWindowMessage({ event: "other" }, { source: fakeWindow, origin: YOUTUBE_EMBED_ORIGIN });
    });
    await poll();
    expect(server.session).toMatchObject({ playing: false, positionSeconds: 0 });
  });

  it("ignores player updates that another frame or window posts", async () => {
    startServer(baseSession(), HOST);
    await open();
    const otherFrame = { postMessage: () => {} };
    await flush(() => {
      // Right shape and origin, wrong sender (another embed on the page).
      postWindowMessage(infoDelivery({ currentTime: 999, playerState: 1 }), {
        source: otherFrame,
        origin: YOUTUBE_EMBED_ORIGIN,
      });
      // The session's own window object, but from a page that isn't YouTube.
      postWindowMessage(infoDelivery({ currentTime: 888, playerState: 1 }), {
        source: fakeWindow,
        origin: "https://evil.example",
      });
      // No source at all (e.g. posted by this window itself).
      postWindowMessage(infoDelivery({ currentTime: 777, playerState: 1 }), { origin: YOUTUBE_EMBED_ORIGIN });
    });
    await poll();
    expect(server.session).toMatchObject({ playing: false, positionSeconds: 0 });

    // The real player still gets through.
    await playerReports({ currentTime: 21, playerState: 1 });
    await poll();
    expect(server.session).toMatchObject({ playing: true, positionSeconds: 21 });
  });

  it("posts every player command to the YouTube origin, never to any origin", async () => {
    startServer(baseSession(), HOST);
    await open();
    await click(button(view!.container, "Play for the team"));
    expect(listening).toBeGreaterThan(0);
    expect(commands.map((c) => c.func)).toContain("playVideo");
    expect(targetOrigins.length).toBeGreaterThan(0);
    expect(new Set(targetOrigins)).toEqual(new Set([YOUTUBE_EMBED_ORIGIN]));
  });

  it("swallows a failed background publish and keeps polling", async () => {
    startServer(baseSession(), HOST);
    await open();
    server.failures.set("PATCH playback", { status: 500, error: "down" });
    await playerReports({ currentTime: 5, playerState: 1 });
    await poll();
    expect(text()).not.toContain("down");
    await poll();
    expect(server.session).toMatchObject({ playing: true, positionSeconds: 5 });
  });

  it("shows a failed play-for-the-team instead of an unhandled rejection", async () => {
    startServer(baseSession(), HOST);
    await open();
    server.failures.set("PATCH playback", { status: 403, error: "Only the host controls playback." });
    await click(button(view!.container, "Play for the team"));
    expect(text()).toContain("Only the host controls playback.");
  });

  it("ends the session: controls go away and the discussion closes", async () => {
    startServer(baseSession(), HOST);
    await open();
    await click(button(view!.container, "End session"));
    expect(server.session.status).toBe("ended");
    expect(text()).toContain("· ended");
    expect(text()).not.toContain("Play for the team");
    expect(messageInput()?.disabled).toBe(true);
    expect(button(view!.container, "Send").disabled).toBe(true);

    // An ended session stops polling and stops publishing playback (the
    // route would answer 409 to every tick).
    const before = server.calls.length;
    await poll(3);
    expect(server.calls.length).toBe(before);
    expect(server.calls.filter((call) => call.method === "PATCH")).toEqual([]);
  });

  it("shows a failed end and leaves the session live", async () => {
    startServer(baseSession(), HOST);
    await open();
    server.failures.set("POST end", { status: 500, error: "Could not reach the database." });
    await click(button(view!.container, "End session"));
    expect(text()).toContain("Could not reach the database.");
    expect(text()).toContain("Play for the team");
  });
});

describe("GroupWatchSessionPage — follower simulation", () => {
  it("waits for the host on a planned session", async () => {
    startServer(baseSession({ status: "scheduled", isHost: false, joinCode: undefined }), FOLLOWER);
    await open();
    expect(text()).toContain("The host will start playback when the team is ready.");
    expect(text()).not.toContain("Start watching together");
    expect(text()).not.toContain("join code");
  });

  it("does not let another frame's player update force a follower to seek", async () => {
    startServer(baseSession({ isHost: false, playing: true, positionSeconds: 30, playbackUpdatedAt: T0 }), FOLLOWER);
    await open();
    await playerReports({ currentTime: 31, playerState: 1 });
    commands = [];
    await flush(() => {
      postWindowMessage(infoDelivery({ currentTime: 500, playerState: 1 }), {
        source: { postMessage: () => {} },
        origin: YOUTUBE_EMBED_ORIGIN,
      });
    });
    await poll();
    expect(commands.some((c) => c.func === "seekTo")).toBe(false);
    expect(commands.some((c) => c.func === "playVideo")).toBe(true);
  });

  it("tracks the host: seeks when behind, plays while the host plays, pauses when the host pauses", async () => {
    startServer(baseSession({ isHost: false, playing: true, positionSeconds: 30, playbackUpdatedAt: T0 }), FOLLOWER);
    await open();
    const frame = iframe();
    expect(new URL(frame!.getAttribute("src")!).searchParams.get("controls")).toBe("0");
    expect(text()).toContain("Playback follows the host");
    expect(text()).not.toContain("Play for the team");

    // Local player at 0, host at 30 → seek and play.
    expect(commands).toContainEqual({ func: "seekTo", args: [30, true] });
    expect(commands.at(-1)?.func).toBe("playVideo");

    // The follower's player catches up; within drift, no further seek.
    commands = [];
    await playerReports({ currentTime: 31, playerState: 1 });
    await poll();
    expect(commands.some((c) => c.func === "seekTo")).toBe(false);
    expect(commands.some((c) => c.func === "playVideo")).toBe(true);

    // The host pauses at 31 on the server.
    server.session = { ...server.session, playing: false, positionSeconds: 31, playbackUpdatedAt: Date.now() };
    commands = [];
    await poll();
    expect(commands.some((c) => c.func === "pauseVideo")).toBe(true);
    expect(commands.some((c) => c.func === "seekTo")).toBe(false);

    // The host scrubs ahead to 120 while paused → the follower seeks there.
    server.session = { ...server.session, positionSeconds: 120, playbackUpdatedAt: Date.now() };
    commands = [];
    await poll();
    expect(commands).toContainEqual({ func: "seekTo", args: [120, true] });
  });

  it("picks up teammates and their messages on the next poll", async () => {
    startServer(baseSession({ isHost: false }), FOLLOWER);
    await open();
    expect(text()).toContain("Watching: Sam");

    teammateSays(TEAMMATE, "Watch the 2AC answer to the K here");
    await poll();
    expect(text()).toContain("Watching: Sam, Ava");
    expect(text()).toContain("Ava · Watch the 2AC answer to the K here");
    expect(text()).not.toContain("No messages yet");
  });

  it("keeps the last snapshot when a poll fails, then recovers", async () => {
    startServer(baseSession({ isHost: false }), FOLLOWER);
    await open();
    server.failures.set("GET session", { status: 503, error: "busy", sticky: true });
    teammateSays(TEAMMATE, "hidden until the poll recovers");
    await poll(2);
    expect(text()).toContain("Watching: Sam");
    expect(text()).not.toContain("hidden until the poll recovers");
    expect(text()).not.toContain("busy");

    server.failures.clear();
    await poll();
    expect(text()).toContain("hidden until the poll recovers");
  });

  it("follows the host ending the session and stops polling", async () => {
    startServer(baseSession({ isHost: false }), FOLLOWER);
    await open();
    server.session = { ...server.session, status: "ended" };
    await poll();
    expect(text()).toContain("· ended");
    expect(messageInput()?.disabled).toBe(true);
    const before = server.calls.length;
    await poll(2);
    expect(server.calls.length).toBe(before);
  });
});

describe("GroupWatchSessionPage — discussion", () => {
  it("sends a message, shows it, and clears the draft", async () => {
    startServer(baseSession({ isHost: false }), FOLLOWER);
    await open({ joinCode: "ABC234" });
    await type(messageInput()!, "  Great crossapplication  ");
    await click(button(view!.container, "Send"));
    const post = server.calls.find((call) => call.method === "POST" && call.path.endsWith("/messages"));
    expect(post?.body).toEqual({ body: "  Great crossapplication  ", code: "ABC234" });
    expect(text()).toContain("Sam · Great crossapplication");
    expect(messageInput()?.value).toBe("");
  });

  it("does not send a blank message", async () => {
    startServer(baseSession(), HOST);
    await open();
    await type(messageInput()!, "   ");
    await click(button(view!.container, "Send"));
    expect(server.calls.some((call) => call.method === "POST" && call.path.endsWith("/messages"))).toBe(false);
  });

  it("shows a send failure and keeps the draft", async () => {
    startServer(baseSession(), HOST);
    await open();
    server.failures.set("POST messages", { status: 429, error: "Slow down — one message a second." });
    await type(messageInput()!, "Is this the 1NR?");
    await click(button(view!.container, "Send"));
    expect(text()).toContain("Slow down — one message a second.");
    expect(messageInput()?.value).toBe("Is this the 1NR?");
    expect(text()).toContain("No messages yet");
  });

  it("plays a whole lesson: host starts, team talks, host plays, pauses and ends", async () => {
    startServer(baseSession({ status: "scheduled" }), HOST);
    await open();
    await click(button(view!.container, "Start watching together"));

    teammateSays(TEAMMATE, "Ready");
    teammateSays(FOLLOWER, "Ready too");
    await poll();
    expect(text()).toContain("Watching: Coach Rivera, Ava, Sam");

    await click(button(view!.container, "Play for the team"));
    await playerReports({ currentTime: 95, playerState: 1 });
    await poll();
    expect(server.session).toMatchObject({ playing: true, positionSeconds: 95 });

    await type(messageInput()!, "Pause here — note the turn");
    await click(button(view!.container, "Send"));
    await playerReports({ currentTime: 96 });
    await click(button(view!.container, "Pause for the team"));
    expect(server.session).toMatchObject({ playing: false, positionSeconds: 96 });

    await click(button(view!.container, "End session"));
    expect(server.session.status).toBe("ended");
    expect(server.messages.map((m) => `${m.displayName}: ${m.body}`)).toEqual([
      "Ava: Ready",
      "Sam: Ready too",
      "Coach Rivera: Pause here — note the turn",
    ]);
  });
});
