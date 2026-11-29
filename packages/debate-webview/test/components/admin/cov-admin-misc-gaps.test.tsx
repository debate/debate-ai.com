/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AuditSection, BuildSection } from "../../../src/components/admin/env/BuildSection";
import { EnvironmentPanel } from "../../../src/components/admin/env/EnvironmentPanel";
import { parseEnvText } from "../../../src/components/admin/env/parse-env";
import type { RebuildResult } from "../../../src/components/admin/env/api";
import { TopicStarterLibraryTree } from "../../../src/components/admin/topic-starters/TopicStarterLibraryTree";
import { TopicStartersAdminPanel } from "../../../src/components/admin/topic-starters/TopicStartersAdminPanel";
import { EmailSettingsPanel } from "../../../src/components/admin/users/EmailSettingsPanel";
import { allByText, bodyText, button, change, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(installDomShims);
beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("parseEnvText", () => {
  it("reports a quote that never closes and keeps parsing later lines", () => {
    const { entries, errors } = parseEnvText('A="never closed\nstill open\nB=ok');
    expect(errors).toEqual(["Line 3: unterminated quote for A."]);
    expect(entries).toEqual([]);
    expect(parseEnvText("A='open\nB=2").errors).toEqual(["Line 2: unterminated quote for A."]);
  });
});

describe("EnvironmentPanel", () => {
  it("shows the status load error instead of the sections", async () => {
    mockFetch([{ match: "/api/admin/env/credentials", respond: { error: "Admins only" }, status: 403 }]);
    mount(<EnvironmentPanel />);
    expect(bodyText()).toContain("Loading…");
    await flush();
    expect(bodyText()).toBe("Admins only");
  });
});

describe("BuildSection", () => {
  const run = (over: Record<string, unknown> = {}) => ({ id: 9, status: "queued", conclusion: null, url: "https://gh/run/9", createdAt: "", sha: null, ...over });

  it("shows a rebuild dispatch failure and re-enables the button", async () => {
    mockFetch([{ match: "/api/admin/env/rebuild", method: "POST", respond: { error: "Workflow not found" }, status: 404 }]);
    const onResult = vi.fn();
    mount(<BuildSection canRebuild result={null} onResult={onResult} />);
    await clickAsync(button("Rebuild without changes"));
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Workflow not found");
    expect(button("Rebuild without changes").disabled).toBe(false);
    expect(onResult).not.toHaveBeenCalled();
  });

  it("lists which GitHub build variables were updated and which were not", async () => {
    const result: RebuildResult = {
      run: run({ status: "completed", conclusion: "failure" }) as RebuildResult["run"],
      dispatchedAt: 1,
      variables: [
        { name: "NEXT_PUBLIC_A", ok: true },
        { name: "NEXT_PUBLIC_B", ok: false, error: "403" },
      ],
      error: null,
    } as unknown as RebuildResult;
    mockFetch([]);
    mount(<BuildSection canRebuild result={result} onResult={vi.fn()} />);
    expect(bodyText()).toContain("NEXT_PUBLIC_A: GitHub Actions variable updated for the build.");
    expect(bodyText()).toContain("NEXT_PUBLIC_B: GitHub variable not updated: 403");
    expect(bodyText()).toContain("Finished: failure");
    expect(document.querySelector("[data-testid=run] a")!.getAttribute("href")).toBe("https://gh/run/9");
  });

  it("keeps polling after a failed poll and shows the error", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let polls = 0;
    const { calls } = mockFetch([
      {
        match: "/api/admin/env/rebuild?runId=9",
        respond: () => {
          polls += 1;
          if (polls === 1) return new Response("{}", { status: 502 });
          return { run: run({ status: "completed", conclusion: "success" }) };
        },
      },
    ]);
    const result = { run: run(), dispatchedAt: 1, variables: [], error: null } as unknown as RebuildResult;
    mount(<BuildSection canRebuild result={result} onResult={vi.fn()} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5010);
    });
    expect(bodyText()).toContain("The request failed (502).");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5010);
    });
    expect(calls.length).toBe(2);
    expect(bodyText()).toContain("Deployed");
  });
});

describe("AuditSection", () => {
  it("shows a load error, and Nothing yet. for an empty log", async () => {
    mockFetch([{ match: "/api/admin/env/audit", respond: { error: "No access" }, status: 403 }]);
    mount(<AuditSection refreshKey={0} />);
    await flush();
    expect(bodyText()).toContain("No access");
    cleanup();
    mockFetch([{ match: "/api/admin/env/audit", respond: { entries: [] } }]);
    mount(<AuditSection refreshKey={0} />);
    await flush();
    expect(bodyText()).toContain("Nothing yet.");
  });
});

describe("EmailSettingsPanel errors", () => {
  const status = { saved: true, endsIn: "wxyz", unreadable: false, envFallback: false, source: "saved" };

  it("shows a failed save and keeps the typed key", async () => {
    mockFetch([
      { match: "/resend-key", method: "POST", respond: { error: "Key rejected by Resend" }, status: 400 },
      { match: "/resend-key", respond: { status: { ...status, saved: false, source: null } } },
    ]);
    const onChanged = vi.fn();
    mount(<EmailSettingsPanel onChanged={onChanged} />);
    await flush();
    const input = document.querySelector("[aria-label='Resend API key']") as HTMLInputElement;
    change(input, "re_bad");
    await clickAsync(button("Save key"));
    expect(bodyText()).toContain("Key rejected by Resend");
    expect(input.value).toBe("re_bad");
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("shows a failed removal and does not remove when the confirm is declined", async () => {
    const { calls } = mockFetch([
      { match: "/resend-key", method: "DELETE", respond: { error: "Could not delete" }, status: 500 },
      { match: "/resend-key", respond: { status } },
    ]);
    mount(<EmailSettingsPanel />);
    await flush();
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await clickAsync(button("Remove key"));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await clickAsync(button("Remove key"));
    expect(bodyText()).toContain("Could not delete");
    expect(bodyText()).toContain("Saved, ends in wxyz");
  });
});

describe("opening a Topic Starter from the admin trees", () => {
  const ITEMS = [
    { id: 1, title: "Neg", parentId: null, isFolder: true, tags: "[]", published: true },
    { id: 2, title: "Elections DA", parentId: 1, isFolder: false, tags: "[]", published: true },
  ];

  it.each([
    ["TopicStartersAdminPanel", () => <TopicStartersAdminPanel />],
    ["TopicStarterLibraryTree", () => <TopicStarterLibraryTree />],
  ])("%s opens the clicked file in the editor in a new tab", async (_name, render) => {
    mockFetch([
      { match: "/api/admin/topic-starters/changes", respond: { changes: [] } },
      { match: "/api/admin/topic-starters", respond: { items: ITEMS } },
    ]);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    mount(render());
    await flush();
    const row = allByText("Elections DA", "button").at(-1)!;
    await clickAsync(row);
    expect(open).toHaveBeenCalledTimes(1);
    const [href, target] = open.mock.calls[0] as [string, string];
    expect(target).toBe("_blank");
    expect(href).toBe("/vcx27/neg/elections-da");
  });
});
