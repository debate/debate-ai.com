// @vitest-environment jsdom
/**
 * @fileoverview Group Lessons panel: signed-out gate, starting a live session,
 * and opening a planned session from the calendar.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { GroupLessonsPanel } from "../src/panels/GroupLessonsPanel";
import { button } from "./helpers/dom";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const VIDEO = "dQw4w9WgXcQ";
const assigned: string[] = [];

let view: Mounted;
const text = () => view.container.textContent ?? "";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

beforeEach(async () => {
  assigned.length = 0;
  vi.stubGlobal("location", { assign: (href: string) => assigned.push(href), origin: "https://debate-ai.com" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/videos")) {
        return json({ videos: [[VIDEO, "Intro lecture", "", "", 0, "", "lecture"]] });
      }
      if (url === "/api/group-watch-sessions" && (!init || init.method === undefined || init.method === "GET")) {
        return json({
          sessions: [
            {
              id: "planned-1",
              hostUserId: "me",
              hostName: "Me",
              organizationId: null,
              title: "Thursday lecture",
              videoId: VIDEO,
              videoTitle: "Intro lecture",
              videoKind: "lecture",
              status: "scheduled",
              scheduledDate: "2026-12-21",
              scheduledTime: "16:30",
              playing: false,
              positionSeconds: 0,
              playbackUpdatedAt: 1,
              createdAt: 1,
              updatedAt: 1,
              isHost: true,
              joinCode: "ABC123",
            },
          ],
        });
      }
      if (url === "/api/group-watch-sessions" && init?.method === "POST") {
        return json(
          {
            session: {
              id: "live-1",
              status: "live",
              joinCode: "JOIN99",
              title: "Intro lecture",
            },
          },
          201,
        );
      }
      return json({ error: "unexpected " + url }, 500);
    }),
  );
  view = await mount(createElement(GroupLessonsPanel));
  await flush(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
});

afterEach(async () => {
  await view.unmount();
  vi.unstubAllGlobals();
});

describe("GroupLessonsPanel", () => {
  it("asks a signed-out visitor to sign in", async () => {
    await view.unmount();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "Sign in to watch with your team." }, 401)),
    );
    view = await mount(createElement(GroupLessonsPanel));
    await flush(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(text()).toContain("Sign in to watch with your team.");
  });

  it("starts a group lesson from a picked lecture", async () => {
    await flush(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
    const hit = [...view.container.querySelectorAll("button")].find((el) => el.textContent === "Intro lecture");
    expect(hit).toBeTruthy();
    await click(hit!);
    await click(button(view.container, "Start group lesson"));
    await flush(async () => {
      await Promise.resolve();
    });
    expect(assigned[0]).toBe("/practice/watch/live-1?code=JOIN99");
  });

  it("opens a planned session from the watch calendar", async () => {
    // Navigate to the month of the planned session (December 2026) when needed.
    let guard = 0;
    while (!text().includes("December 2026") && guard++ < 12) {
      await click(view.container.querySelector('button[aria-label="Previous month"]')!);
      await flush(async () => {
        await Promise.resolve();
      });
    }
    const day = [...view.container.querySelectorAll("button")].find((el) => el.textContent?.startsWith("21"));
    // December 2026: the 21st is a Monday. Click the day cell labelled 21 that is in-month.
    const cells = [...view.container.querySelectorAll("button")].filter((el) => el.textContent?.trim() === "21");
    expect(cells.length).toBeGreaterThan(0);
    await click(cells[0]);
    await flush(async () => {
      await Promise.resolve();
    });
    expect(text()).toContain("Thursday lecture");
    const planned = [...view.container.querySelectorAll("button")].find((el) => el.textContent?.includes("Thursday lecture"));
    await click(planned!);
    await flush(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(assigned.at(-1)).toBe("/practice/watch/planned-1?code=ABC123");
    const started = (fetch as unknown as { mock: { calls: [RequestInfo, RequestInit | undefined][] } }).mock.calls.some(
      ([input]) => String(input).includes("/start"),
    );
    expect(started).toBe(false);
    void day;
  });

  it("says the sessions couldn't load, not that there are none, and loads them on Try again", async () => {
    await view.unmount();
    const working = fetch;
    let busy = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo, init?: RequestInit) =>
        busy && String(input) === "/api/group-watch-sessions"
          ? json({ error: "The server is busy.", busy: true }, 503)
          : working(input, init),
      ),
    );
    view = await mount(createElement(GroupLessonsPanel));
    await flush(async () => {});
    expect(text()).toContain("Couldn't load your team's sessions.");
    expect(text()).not.toContain("No watching sessions on this day.");
    expect(text()).not.toContain("Group lessons, the watch calendar, and session chat stay with signed-in teammates.");

    busy = false;
    await click(button(view.container, "Try again"));
    await flush(async () => {});
    expect(text()).not.toContain("Couldn't load your team's sessions.");
  });

  it("keeps a just-planned session on the calendar when the refresh after it fails", async () => {
    await flush(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo, init?: RequestInit) => {
        if (init?.method !== "POST") return json({ error: "The server is busy.", busy: true }, 503);
        const draft = JSON.parse(String(init.body)) as Record<string, unknown>;
        return json({ session: { ...draft, id: "planned-2", status: "scheduled", joinCode: "NEW222" } }, 201);
      }),
    );
    await click(button(view.container, "Intro lecture"));
    await type(view.container.querySelector<HTMLInputElement>("#group-lesson-title")!, "Friday film study");
    await click(button(view.container, "Plan on the calendar"));
    await click(button(view.container, "Schedule watching session"));
    await flush(async () => {});
    expect(text()).toContain("Friday film study");
    expect(text()).toContain("Couldn't load your team's sessions.");
  });
});
