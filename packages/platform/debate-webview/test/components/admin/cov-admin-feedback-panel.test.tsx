/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { FeedbackPanel } from "../../../src/components/admin/users/FeedbackPanel";
import type { AdminFeedbackRow } from "../../../src/lib/feedback/feedback";
import {
  bodyText,
  button,
  change,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
} from "../../helpers/dom";

const API = "/api/admin/feedback";

function row(over: Partial<AdminFeedbackRow> = {}): AdminFeedbackRow {
  return {
    id: 1,
    email: "ada@example.com",
    message: "Love the flow tool",
    type: "feedback",
    page: "/tools/flow",
    userId: "u1",
    userName: "Ada",
    createdAt: "2026-03-04T05:06:07.000Z",
    recordingKey: null,
    ...over,
  };
}

const ROWS = [
  row(),
  row({ id: 2, email: "anon@example.com", message: "Cards are slow", page: null, userId: null, userName: null }),
  row({ id: 3, email: "bob@example.com", message: "Add dark mode", page: "/settings", userId: "u3", userName: null }),
];

const filterInput = () => document.querySelector("[aria-label='Filter feedback']") as HTMLInputElement;
const items = () => [...document.querySelectorAll<HTMLElement>("li[data-feedback-id]")];

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("FeedbackPanel", () => {
  it("loads feedback with credentials and shows sender, context and message", async () => {
    const withRecording = [
      row({ recordingKey: "site-feedback/abc.webm" }),
      ROWS[1],
      ROWS[2],
    ];
    const { calls } = mockFetch([{ method: "GET", match: API, respond: { feedback: withRecording } }]);
    mount(<FeedbackPanel />);
    expect(bodyText()).toContain("Loading…");
    await flush();
    expect(calls[0].init!.credentials).toBe("include");
    expect(items()).toHaveLength(3);
    expect(bodyText()).toContain("3 of 3");

    const [named, anon, signedIn] = items();
    expect(named.querySelector("a")!.getAttribute("href")).toBe("mailto:ada@example.com");
    expect(named.textContent).toContain("Feedback · ");
    expect(named.textContent).toContain("Ada · ");
    expect(named.textContent).toContain(new Date("2026-03-04T05:06:07.000Z").toLocaleString());
    expect(named.textContent).toContain("from /tools/flow");
    expect(named.textContent).toContain("Love the flow tool");
    expect(named.querySelector(`a[href="${API}/recording?id=1"]`)!.textContent).toContain(
      "Download screen recording",
    );
    expect(anon.textContent).toContain("Feedback · ");
    expect(anon.textContent).toContain("signed out · ");
    expect(anon.textContent).not.toContain("from ");
    expect(anon.textContent).not.toContain("Download screen recording");
    // A signed-in user without a display name shows neither a name nor "signed out".
    expect(signedIn.textContent).not.toContain("signed out");
    expect(signedIn.textContent).not.toContain("·  ·");
  });

  it("shows the empty state", async () => {
    mockFetch([{ method: "GET", match: API, respond: { feedback: [] } }]);
    mount(<FeedbackPanel />);
    await flush();
    expect(bodyText()).toContain("No feedback yet.");
    expect(bodyText()).toContain("0 of 0");
  });

  it("filters case-insensitively across email, message, name and page", async () => {
    mockFetch([{ method: "GET", match: API, respond: { feedback: ROWS } }]);
    mount(<FeedbackPanel />);
    await flush();

    change(filterInput(), "  CARDS ");
    expect(items().map((li) => li.dataset.feedbackId)).toEqual(["2"]);
    expect(bodyText()).toContain("1 of 3");

    change(filterInput(), "ada");
    expect(items().map((li) => li.dataset.feedbackId)).toEqual(["1"]);
    change(filterInput(), "/settings");
    expect(items().map((li) => li.dataset.feedbackId)).toEqual(["3"]);
    change(filterInput(), "BOB@");
    expect(items().map((li) => li.dataset.feedbackId)).toEqual(["3"]);

    change(filterInput(), "zzz");
    expect(items()).toHaveLength(0);
    expect(bodyText()).toContain("Nothing matches that filter.");

    change(filterInput(), "");
    expect(items()).toHaveLength(3);
  });

  it("shows the server's error, or a fallback, instead of a loading state", async () => {
    mockFetch([{ method: "GET", match: API, respond: { error: "Admins only" }, status: 403 }]);
    mount(<FeedbackPanel />);
    await flush();
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Admins only");
    expect(bodyText()).not.toContain("Loading…");
    expect(bodyText()).not.toContain("No feedback yet.");
    cleanup();

    mockFetch([{ method: "GET", match: API, respond: {}, status: 500 }]);
    mount(<FeedbackPanel />);
    await flush();
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Could not load feedback");
  });

  it("refreshes, disabling the button while loading, and clears an earlier error", async () => {
    let attempt = 0;
    let release!: (r: Response) => void;
    globalThis.fetch = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) return jsonResponse({ error: "flaky" }, 500);
      return new Promise<Response>((resolve) => (release = resolve));
    }) as unknown as typeof fetch;
    mount(<FeedbackPanel />);
    await flush();
    expect(bodyText()).toContain("flaky");

    await clickAsync(button("Refresh"));
    expect(button("Loading…").disabled).toBe(true);
    await act(async () => release(jsonResponse({ feedback: [ROWS[0]] })));
    await flush();
    expect(bodyText()).not.toContain("flaky");
    expect(items()).toHaveLength(1);
    expect(button("Refresh").disabled).toBe(false);
  });

  it("deletes one row by id and removes it from the list", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: API, respond: { feedback: ROWS } },
      { method: "DELETE", match: API, respond: { ok: true } },
    ]);
    mount(<FeedbackPanel />);
    await flush();
    const target = items()[1];
    await clickAsync(button("Delete", target));
    const del = calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe(`${API}?id=2`);
    expect(del.init!.credentials).toBe("include");
    expect(items().map((li) => li.dataset.feedbackId)).toEqual(["1", "3"]);
    expect(bodyText()).toContain("2 of 2");
  });

  it("marks only the row being deleted and keeps it on a failed delete", async () => {
    let release!: (r: Response) => void;
    globalThis.fetch = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") return new Promise<Response>((resolve) => (release = resolve));
      return jsonResponse({ feedback: ROWS });
    }) as unknown as typeof fetch;
    mount(<FeedbackPanel />);
    await flush();
    await clickAsync(button("Delete", items()[0]));
    expect(button("Deleting…", items()[0]).disabled).toBe(true);
    expect(button("Delete", items()[1]).disabled).toBe(false);

    await act(async () => release(jsonResponse({ error: "Not allowed" }, 403)));
    await flush();
    expect(items()).toHaveLength(3);
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Not allowed");
    expect(button("Delete", items()[0]).disabled).toBe(false);
  });

  it("falls back to a generic message when a delete fails without a body", async () => {
    mockFetch([
      { method: "GET", match: API, respond: { feedback: ROWS } },
      { method: "DELETE", match: API, respond: new Response("boom", { status: 500 }) },
    ]);
    mount(<FeedbackPanel />);
    await flush();
    await clickAsync(button("Delete", items()[0]));
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Could not delete");
    expect(items()).toHaveLength(3);
  });
});
