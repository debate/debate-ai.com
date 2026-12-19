/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { CardTextR2Panel } from "../../../src/components/admin/data/CardTextR2Panel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, jsonResponse, mockFetch, mount } from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const API = "/api/admin/debate-cards/move-text";

const progressLines = () => [...document.querySelectorAll("span.text-sm")].map((s) => s.textContent!);

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CardTextR2Panel", () => {
  it("starts idle with no progress lines", () => {
    mount(<CardTextR2Panel />);
    expect(button("Move card search text to R2").disabled).toBe(false);
    expect(progressLines()).toEqual([]);
    expect(bodyText()).not.toContain("Stop");
  });

  it("moves cards then caselist documents, paging by afterId and totalling the counts", async () => {
    const bodies: any[] = [];
    const queue: Record<string, any[]> = {
      cards: [
        { moved: 200, charsFreed: 512 * 1024, nextAfterId: 200, done: false },
        { moved: 150, charsFreed: 3 * 1024 * 1024, nextAfterId: 350, done: true },
      ],
      "caselist-docs": [{ moved: 7, charsFreed: 2 * 1024 * 1024 * 1024, nextAfterId: 9, done: true }],
    };
    mockFetch([{ method: "POST", match: API, respond: (call: FetchCall) => (bodies.push(call.body), queue[(call.body as any).kind].shift()) }]);
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await flush();

    expect(bodies).toEqual([
      { kind: "cards", afterId: 0, limit: 200 },
      { kind: "cards", afterId: 200, limit: 200 },
      { kind: "caselist-docs", afterId: 0, limit: 10 },
    ]);
    expect(progressLines()).toEqual([
      "Moved 350 cards, 3.5 MB out of D1 (done)",
      "Moved 7 caselist documents, 2.00 GB out of D1 (done)",
    ]);
    expect(button("Move card search text to R2").disabled).toBe(false);
    expect(bodyText()).not.toContain("Stop");
  });

  it("formats sizes in KB below a megabyte", async () => {
    mockFetch([{ method: "POST", match: API, respond: { moved: 1, charsFreed: 1536, nextAfterId: 1, done: true } }]);
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await flush();
    expect(progressLines()[0]).toBe("Moved 1 cards, 1.5 KB out of D1 (done)");
  });

  it("shows live progress with an ellipsis, and disables the start button while moving", async () => {
    let release!: (r: Response) => void;
    let n = 0;
    globalThis.fetch = vi.fn(() => {
      n += 1;
      if (n === 1) return Promise.resolve(jsonResponse({ moved: 10, charsFreed: 1024, nextAfterId: 10, done: false }));
      return new Promise<Response>((resolve) => (release = resolve));
    }) as unknown as typeof fetch;
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    expect(button("Moving…").disabled).toBe(true);
    expect(progressLines()).toEqual(["Moved 10 cards, 1.0 KB out of D1…"]);
    expect(button("Stop").disabled).toBe(false);
    await act(async () => release(jsonResponse({ error: "stop the test" }, 500)));
    await flush();
  });

  it("Stop ends the run after the current page, leaving '(stopped)' and skipping later phases", async () => {
    let release!: (r: Response) => void;
    const kinds: string[] = [];
    globalThis.fetch = vi.fn((_u: RequestInfo | URL, init?: RequestInit) => {
      kinds.push(JSON.parse(init!.body as string).kind);
      return new Promise<Response>((resolve) => (release = resolve));
    }) as unknown as typeof fetch;
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await clickAsync(button("Stop"));
    expect(button("Stopping…").disabled).toBe(true);
    await act(async () => release(jsonResponse({ moved: 5, charsFreed: 2048, nextAfterId: 5, done: false })));
    await flush();
    expect(kinds).toEqual(["cards"]);
    expect(progressLines()).toEqual(["Moved 5 cards, 2.0 KB out of D1 (stopped)"]);
    expect(button("Move card search text to R2").disabled).toBe(false);
  });

  it("stops between phases when requested during the last page of a phase", async () => {
    let release!: (r: Response) => void;
    const kinds: string[] = [];
    globalThis.fetch = vi.fn((_u: RequestInfo | URL, init?: RequestInit) => {
      kinds.push(JSON.parse(init!.body as string).kind);
      return new Promise<Response>((resolve) => (release = resolve));
    }) as unknown as typeof fetch;
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await clickAsync(button("Stop"));
    await act(async () => release(jsonResponse({ moved: 1, charsFreed: 1, nextAfterId: 1, done: true })));
    await flush();
    expect(kinds).toEqual(["cards"]);
    expect(progressLines()).toEqual(["Moved 1 cards, 0.0 KB out of D1 (done)"]);
  });

  it("surfaces the server's details, then error, then a phase-specific fallback", async () => {
    mockFetch([{ method: "POST", match: API, respond: { error: "bad", details: "R2 bucket missing" }, status: 500 }]);
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await flush();
    expect(bodyText()).toContain("R2 bucket missing");
    expect(button("Move card search text to R2").disabled).toBe(false);
    cleanup();

    mockFetch([{ method: "POST", match: API, respond: { error: "Unauthorized" }, status: 401 }]);
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await flush();
    expect(bodyText()).toContain("Unauthorized");
    cleanup();

    mockFetch([{ method: "POST", match: API, respond: {}, status: 500 }]);
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await flush();
    expect(bodyText()).toContain("Moving cards failed");
  });

  it("names the caselist phase in its failure message and keeps the finished phase's progress", async () => {
    mockFetch([
      { method: "POST", match: API, respond: { moved: 3, charsFreed: 1024, nextAfterId: 3, done: true }, once: true },
      { method: "POST", match: API, respond: {}, status: 500 },
    ]);
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await flush();
    expect(bodyText()).toContain("Moving caselist documents failed");
    expect(progressLines()[0]).toBe("Moved 3 cards, 1.0 KB out of D1 (done)");
    expect(progressLines()[1]).toBe("Moved 0 caselist documents, 0.0 KB out of D1 (stopped)");
  });

  it("resets progress and errors when started again", async () => {
    mockFetch([
      { method: "POST", match: API, respond: {}, status: 500, once: true },
      { method: "POST", match: API, respond: { moved: 2, charsFreed: 0, nextAfterId: 2, done: true } },
    ]);
    mount(<CardTextR2Panel />);
    await clickAsync(button("Move card search text to R2"));
    await flush();
    expect(bodyText()).toContain("Moving cards failed");
    await clickAsync(button("Move card search text to R2"));
    await flush();
    expect(bodyText()).not.toContain("failed");
    expect(progressLines()).toEqual(["Moved 2 cards, 0.0 KB out of D1 (done)", "Moved 2 caselist documents, 0.0 KB out of D1 (done)"]);
  });
});
