/**
 * @fileoverview The tournament-brackets admin route: who may call it, how it
 * lists match outcomes, and how a batch is handed to the fill job.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ADMIN, MODERATOR, access } from "./helpers/access";
import { freshDb, request, type DB } from "./helpers/db";

vi.mock("@/lib/auth/session", async () => (await import("./helpers/access")).sessionMock);
vi.mock("@/lib/database/context", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("./helpers/access")).contextMock,
}));

const jobs = vi.hoisted(() => ({
  fillTournamentBrackets: vi.fn(),
  listTournamentBracketRows: vi.fn(),
}));
vi.mock("@/lib/videos/fill-tournament-brackets", () => ({
  BRACKET_LIST_STATUSES: ["matched", "not_found", "ambiguous", "error"],
  fillTournamentBrackets: jobs.fillTournamentBrackets,
  listTournamentBracketRows: jobs.listTournamentBracketRows,
}));

const tournamentBrackets = await import("../src/api/admin/videos/tournament-brackets");

let db: DB;

beforeEach(async () => {
  vi.stubEnv("ADMIN_EMAILS", ADMIN);
  vi.stubEnv("CARD_IMPORT_TOKEN", "");
  db = await freshDb();
  access.db = db;
  access.email = ADMIN;
  for (const job of Object.values(jobs)) job.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("tournament brackets admin route", () => {
  it("refuses a moderator", async () => {
    access.email = MODERATOR;
    expect((await tournamentBrackets.GET(request("/x?status=matched"))).status).toBe(403);
    expect((await tournamentBrackets.POST(request("/x", { method: "POST", body: {} }))).status).toBe(403);
    expect(jobs.listTournamentBracketRows).not.toHaveBeenCalled();
    expect(jobs.fillTournamentBrackets).not.toHaveBeenCalled();
  });

  it("lists the requested match statuses and ignores unknown ones", async () => {
    jobs.listTournamentBracketRows.mockResolvedValue({ rows: [{ videoId: "a" }], total: 1 });
    const res = await tournamentBrackets.GET(request("/x?status=matched, bogus ,error"));
    expect(await res.json()).toEqual({ rows: [{ videoId: "a" }], total: 1 });
    expect(jobs.listTournamentBracketRows).toHaveBeenCalledWith(db, ["matched", "error"]);
  });

  it("defaults the list to not_found", async () => {
    jobs.listTournamentBracketRows.mockResolvedValue({ rows: [], total: 0 });
    await tournamentBrackets.GET(request("/x"));
    expect(jobs.listTournamentBracketRows).toHaveBeenCalledWith(db, ["not_found"]);
  });

  it("matches one batch from the requested since", async () => {
    jobs.fillTournamentBrackets.mockResolvedValue({ checked: 2, statuses: { matched: 2 }, remaining: 0, total: 2, requests: 1 });
    const res = await tournamentBrackets.POST(request("/x", { method: "POST", body: { since: 1_800_000_000 } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, checked: 2, remaining: 0 });
    expect(jobs.fillTournamentBrackets).toHaveBeenCalledWith(db, { since: 1_800_000_000 });
  });
});
