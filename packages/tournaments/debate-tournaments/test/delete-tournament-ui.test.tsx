// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { AdminView } from "../src/ui/pages/TournamentAdminPage";
import { UpcomingTournamentsPage } from "../src/ui/pages/UpcomingTournamentsPage";
import type { TournamentAdmin } from "../src/ui/client";
import { byText, click, clientWith, contextValue, render, settle, text, unmountAll } from "./helpers/dom";

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const view = (patch: Partial<TournamentAdmin> = {}): TournamentAdmin => ({
  viewer: { username: "owner@example.com", name: "Olive Owner", mock: false },
  tourn: {
    id: 7,
    name: "Golden Gate Invitational",
    webname: "golden-gate",
    city: "Oakland",
    state: "CA",
    country: "US",
    tz: "America/Los_Angeles",
    start: "2031-04-11T16:00:00Z",
    end: "2031-04-12T23:00:00Z",
    regStart: null,
    regEnd: null,
    hidden: false,
  },
  events: [],
  schools: [],
  entries: [],
  judges: [],
  rooms: [],
  rounds: [],
  resultSets: [],
  ...patch,
});

describe("DeleteTournamentButton on the admin view", () => {
  it("asks the owner to confirm, then deletes", async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    const calls: Array<[string, string | undefined]> = [];
    const client = clientWith((path, init) => {
      calls.push([path, init?.method]);
      if (init?.method === "DELETE") return { ok: true, id: 7 };
      return [];
    });
    const onDeleted = vi.fn();
    const el = await render(<AdminView view={view()} onDeleted={onDeleted} />, contextValue({ client }));
    const button = byText(el, "button", "Delete") as HTMLElement;
    expect(button).toBeTruthy();
    await click(button);
    await settle();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Golden Gate Invitational"));
    expect(calls).toContainEqual(["/api/tabroom/host/tourns/7", "DELETE"]);
    expect(onDeleted).toHaveBeenCalled();
  });

  it("does not delete when the owner cancels the confirm", async () => {
    vi.stubGlobal("confirm", vi.fn(() => false));
    const calls: string[] = [];
    const client = clientWith((path, init) => {
      calls.push(`${init?.method ?? "GET"} ${path}`);
      return [];
    });
    const el = await render(<AdminView view={view()} />, contextValue({ client }));
    await click(byText(el, "button", "Delete"));
    await settle();
    expect(calls.some((c) => c.startsWith("DELETE"))).toBe(false);
  });

  it("hides Delete on the demo admin view", async () => {
    const demo = view({
      viewer: { username: "demo.admin", name: "Demo Admin", mock: true },
      tourn: { ...view().tourn, id: 90001, name: "Demo Open" },
    });
    const el = await render(<AdminView view={demo} />, contextValue({ client: clientWith(() => []) }));
    expect(text(el)).not.toContain("Delete");
  });
});

describe("Delete on the upcoming list", () => {
  const hosted = {
    id: "11",
    tournId: 11,
    webname: "hosted-cup",
    name: "Hosted Cup",
    location: "Oakland",
    state: "CA",
    country: "US",
    start: new Date(Date.now() + 86_400_000).toISOString(),
    end: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    source: "hosted" as const,
  };
  const other = { ...hosted, id: "12", tournId: 12, name: "Someone Else's Cup", webname: "other" };

  it("shows Delete only on tournaments the signed-in user created", async () => {
    const client = clientWith((path) => {
      if (path.includes("/host/demo")) return { tournId: 90001, username: "demo" };
      if (path.includes("/rest/circuits/active")) return [];
      if (path.endsWith("/pages/invite/upcoming")) return [hosted, other];
      if (path.includes("/host/tourns") && !path.includes("/host/tourns/")) {
        return { tournaments: [{ id: 11, name: "Hosted Cup", webname: "hosted-cup", start: hosted.start, end: hosted.end, tz: null, hidden: false, eventCount: 1 }] };
      }
      if (path.endsWith("/rounds")) return [];
      if (path.includes("/results")) return {};
      return [];
    });
    const el = await render(<UpcomingTournamentsPage />, contextValue({ client }));
    await settle();
    expect(text(el)).toContain("Hosted Cup");
    const deletes = [...el.querySelectorAll("button")].filter((b) => b.textContent?.includes("Delete"));
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.getAttribute("aria-label")).toBe("Delete Hosted Cup");
  });
});
