/** @vitest-environment jsdom */
/**
 * @fileoverview "Find me a match": searching, the empty and error states,
 * "Find another" excluding what was shown, and sending a request with the
 * match's opaque token.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { MatchFinder } from "../../src/practice-partners/ui/MatchFinder";
import { DEFAULT_PRACTICE_PROFILE, MAX_MATCH_EXCLUDES } from "../../src/practice-partners/types";
import { bodyText, button, change, cleanup, click, flush, mockFetch, mount, submit } from "../helpers/panel-dom";
import { anonymousMatch } from "../helpers/practice-partners-fixtures";

const VIEWER = { ...DEFAULT_PRACTICE_PROFILE, formats: ["pf" as const], level: "varsity" as const };
const matchRoute = (respond: unknown, status = 200) => ({ method: "POST", match: "/api/practice-partners/match", respond, status });

describe("MatchFinder", () => {
  afterEach(cleanup);

  it("asks the viewer to save a profile first when they have none", () => {
    mount(<MatchFinder viewerPreferences={null} onRequest={vi.fn()} />);
    expect(bodyText()).toContain("Save your practice profile above first");
    cleanup();
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    expect(bodyText()).not.toContain("Save your practice profile above first");
  });

  it("finds an anonymous match, showing fit but never a name", async () => {
    const { calls } = mockFetch([matchRoute({ match: anonymousMatch() })]);
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    click(button("Find me a match"));
    expect(bodyText()).toContain("Finding a match…");
    await flush();

    expect(calls[0]!.body).toEqual({ format: null, exclude: [] });
    const text = bodyText();
    expect(text).toContain("Anonymous debater");
    expect(text).toContain("Varsity · Fast / spreading");
    expect(text).toContain("Great match · 82% compatible");
    expect(text).toContain("Also judges");
    expect(text).toContain("Public Forum");
    expect(text).toContain("Policy");
    expect(text).toContain("Critiques");
    expect(text).toContain("Theory & T");
    expect(text).toContain("see who the other is once they accept");
    expect(text).not.toContain("tok-1");
  });

  it("filters by the chosen format", async () => {
    const { calls } = mockFetch([matchRoute({ match: anonymousMatch() })]);
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    change(document.querySelector("#practice-match-format")!, "ld");
    click(button("Find me a match"));
    await flush();
    expect(calls[0]!.body).toEqual({ format: "ld", exclude: [] });
  });

  it("labels an unranked match, 'Any format' for one with no formats, and hides 'Also judges'", async () => {
    mockFetch([matchRoute({ match: anonymousMatch({ label: null, formats: [], alsoJudges: false, sharedFormats: [] }) })]);
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    click(button("Find me a match"));
    await flush();
    expect(bodyText()).toContain("Match · 82% compatible");
    expect(bodyText()).toContain("Any format");
    expect(bodyText()).not.toContain("Also judges");
  });

  it("explains when nobody is open, and when nobody else is left after earlier matches", async () => {
    let first = true;
    mockFetch([matchRoute(() => ({ match: first ? null : anonymousMatch() }))]);
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    click(button("Find me a match"));
    await flush();
    expect(bodyText()).toContain("Nobody suitable is open to challenges right now — try any format");
    expect(bodyText()).not.toContain("Anonymous debater");

    first = false;
    click(button("Find me a match"));
    await flush();
    expect(bodyText()).toContain("Anonymous debater");
    first = true;
    click(button("Find another"));
    await flush();
    expect(bodyText()).toContain("No one else fits right now");
    expect(bodyText()).not.toContain("Nobody suitable");
    expect(bodyText()).not.toContain("Anonymous debater");
  });

  it("shows the server's error and recovers on the next search", async () => {
    let fail = true;
    mockFetch([
      {
        method: "POST",
        match: "/match",
        respond: () => (fail ? new Response(JSON.stringify({ error: "Match service is down." }), { status: 500 }) : { match: anonymousMatch() }),
      },
    ]);
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    click(button("Find me a match"));
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Match service is down.");
    expect(button("Find me a match").disabled).toBe(false);

    fail = false;
    click(button("Find me a match"));
    await flush();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(bodyText()).toContain("Anonymous debater");
  });

  it("falls back to a generic message when the request rejects with a non-Error", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject("offline")) as unknown as typeof fetch;
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    click(button("Find me a match"));
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Could not find a match right now.");
  });

  it("'Find another' skips every match already shown, capped at the exclude limit", async () => {
    let n = 0;
    const { calls } = mockFetch([matchRoute(() => ({ match: anonymousMatch({ token: `t${++n}` }) }))]);
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    click(button("Find me a match"));
    await flush();
    click(button("Find another"));
    await flush();
    click(button("Find another"));
    await flush();
    expect(calls.map((call) => (call.body as { exclude: string[] }).exclude)).toEqual([[], ["t1"], ["t1", "t2"]]);

    // A fresh search starts the seen list over.
    click(button("Find me a match"));
    await flush();
    expect((calls[3]!.body as { exclude: string[] }).exclude).toEqual([]);

    for (let i = 0; i < MAX_MATCH_EXCLUDES + 3; i++) {
      click(button("Find another"));
      await flush(1);
    }
    const last = calls[calls.length - 1]!.body as { exclude: string[] };
    expect(last.exclude).toHaveLength(MAX_MATCH_EXCLUDES);
  });

  it("sends a request with the match token, then shows it as sent", async () => {
    mockFetch([matchRoute({ match: anonymousMatch({ token: "secret-token" }) })]);
    const onRequest = vi.fn().mockResolvedValue(undefined);
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={onRequest} />);
    click(button("Find me a match"));
    await flush();

    click(button("Send request"));
    const form = document.querySelector("form")!;
    expect(form.getAttribute("aria-label")).toBe("Send a practice request to your match");
    change(document.querySelector("#challenge-match-topic")!, "  Resolved: X  ");
    submit(form);
    await flush();

    expect(onRequest).toHaveBeenCalledWith({
      format: "pf",
      topic: "Resolved: X",
      message: "",
      proposedAt: null,
      matchToken: "secret-token",
    });
    expect(document.querySelector("form")).toBeNull();
    expect(document.querySelector('[role="status"]')?.textContent).toContain("Request sent — your match has been notified");
    expect(button("Request sent").disabled).toBe(true);
  });

  it("closes the request form on Cancel and resets it when searching again", async () => {
    mockFetch([matchRoute({ match: anonymousMatch() })]);
    mount(<MatchFinder viewerPreferences={VIEWER} onRequest={vi.fn()} />);
    click(button("Find me a match"));
    await flush();
    click(button("Send request"));
    expect(document.querySelector("form")).not.toBeNull();
    click(button("Cancel"));
    expect(document.querySelector("form")).toBeNull();
    click(button("Send request"));
    click(button("Find another"));
    await flush();
    expect(document.querySelector("form")).toBeNull();
  });
});
