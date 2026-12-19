/**
 * `DELETE /host/tourns/:id` — only the creator or an existing admin may
 * remove a hosted tournament, and the demo stays.
 */

import { beforeAll, describe, expect, it } from "vite-plus/test";
import { applySqlFile, applyTabroomSchema, createSqliteD1, pkgPath } from "./helpers/sqlite-d1";
import { createTournamentsHandler } from "../src/api/handler";
import { runWithTabroomDb } from "../src/db/runtime";
import { DEMO_TOURN_ID } from "../src/host/demo-account";
import { canDeleteTournament, isProtectedTournament } from "../src/host/delete-tournament";

const d1 = createSqliteD1();

beforeAll(() => {
  applyTabroomSchema(d1);
  applySqlFile(d1, pkgPath("test/fixtures/tournament.sql"));
});

const handler = createTournamentsHandler({
  basePath: "/api/tournaments",
  getDb: () => d1,
  getUser: (req) => (req.headers.get("x-user") ? { email: req.headers.get("x-user") } : null),
});

async function call(path: string, init: RequestInit = {}) {
  const res = await handler(new Request(`https://debate-ai.test/api/tournaments${path}`, init));
  const text = await res.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body };
}

const asUser = (email?: string): RequestInit => ({
  headers: email ? { "x-user": email } : {},
});

const tournament = (name: string) => ({
  name,
  scheduledType: "in-person",
  venue: "Glenbrook High",
  city: "San Jose",
  state: "CA",
  country: "us",
  tz: "America/Los_Angeles",
  start: "2031-04-11T16:00:00.000Z",
  end: "2031-04-12T02:00:00.000Z",
  currency: "usd",
  events: [{ format: "policy" }, { format: "ld" }],
});

async function createAs(email: string, name: string) {
  const created = await call("/host/tourns", {
    method: "POST",
    headers: { "content-type": "application/json", "x-user": email },
    body: JSON.stringify(tournament(name)),
  });
  expect(created.status).toBe(201);
  return created.body.tournament as { id: number; name: string };
}

const rows = (sql: string, ...params: unknown[]) =>
  runWithTabroomDb(d1, async () => (await d1.prepare(sql).bind(...params).all<Record<string, unknown>>()).results);

describe("isProtectedTournament", () => {
  it("covers the demo tournament and not ids a host can be given", () => {
    expect(isProtectedTournament(DEMO_TOURN_ID)).toBe(true);
    expect(isProtectedTournament(90002)).toBe(false);
    expect(isProtectedTournament(42)).toBe(false);
  });
});

describe("DELETE /host/tourns/:id", () => {
  it("refuses an anonymous caller", async () => {
    const tourn = await createAs("owner-del@example.com", "Anon Delete Cup");
    expect((await call(`/host/tourns/${tourn.id}`, { method: "DELETE" })).status).toBe(401);
    expect((await rows("SELECT id FROM tourn WHERE id = ?", tourn.id)).length).toBe(1);
  });

  it("refuses a signed-in stranger", async () => {
    const tourn = await createAs("owner-del@example.com", "Stranger Delete Cup");
    const denied = await call(`/host/tourns/${tourn.id}`, { method: "DELETE", ...asUser("stranger-del@example.com") });
    expect(denied.status).toBe(403);
    expect(denied.body.detail).toMatch(/creator or an admin/);
    expect((await rows("SELECT id FROM tourn WHERE id = ?", tourn.id)).length).toBe(1);
  });

  it("lets the creator delete, and removes the tournament's rows", async () => {
    const tourn = await createAs("owner-del@example.com", "Owner Delete Cup");
    const events = await rows("SELECT id FROM event WHERE tourn = ?", tourn.id);
    expect(events.length).toBe(2);

    const deleted = await call(`/host/tourns/${tourn.id}`, { method: "DELETE", ...asUser("owner-del@example.com") });
    expect(deleted).toMatchObject({ status: 200, body: { ok: true, id: tourn.id } });

    expect(await rows("SELECT id FROM tourn WHERE id = ?", tourn.id)).toEqual([]);
    expect(await rows("SELECT id FROM event WHERE tourn = ?", tourn.id)).toEqual([]);
    expect(await rows("SELECT id FROM entry WHERE tourn = ?", tourn.id)).toEqual([]);
    expect(await rows("SELECT id FROM permission WHERE tourn = ?", tourn.id)).toEqual([]);
    expect(await rows("SELECT id FROM tourn_site WHERE tourn = ?", tourn.id)).toEqual([]);
    expect((await call(`/rest/tourns/${tourn.id}/invite`)).status).toBe(404);
  });

  it("lets a tournament admin delete, matching the admin-view rule", async () => {
    const tourn = await createAs("owner-del@example.com", "Admin Delete Cup");
    await runWithTabroomDb(d1, async () => {
      await d1
        .prepare("INSERT INTO person (email, first, last, site_admin) VALUES (?, ?, ?, ?)")
        .bind("tab-admin-del@example.com", "Tab", "Admin", 0)
        .all();
      const person = (await d1.prepare("SELECT id FROM person WHERE email = ?").bind("tab-admin-del@example.com").all<{ id: number }>()).results[0];
      await d1
        .prepare("INSERT INTO permission (tourn, person, tag) VALUES (?, ?, ?)")
        .bind(tourn.id, person.id, "admin")
        .all();
    });

    expect((await call(`/host/tourns/${tourn.id}`, { method: "DELETE", ...asUser("tab-admin-del@example.com") })).status).toBe(200);
    expect(await rows("SELECT id FROM tourn WHERE id = ?", tourn.id)).toEqual([]);
  });

  it("lets a site admin delete someone else's tournament", async () => {
    const tourn = await createAs("owner-del@example.com", "Site Admin Delete Cup");
    await runWithTabroomDb(d1, async () => {
      await d1
        .prepare("INSERT INTO person (email, first, last, site_admin) VALUES (?, ?, ?, ?)")
        .bind("site-admin-del@example.com", "Site", "Admin", 1)
        .all();
    });
    expect((await call(`/host/tourns/${tourn.id}`, { method: "DELETE", ...asUser("site-admin-del@example.com") })).status).toBe(200);
  });

  it("refuses an editor who is not an owner or admin", async () => {
    const tourn = await createAs("owner-del@example.com", "Editor Delete Cup");
    await runWithTabroomDb(d1, async () => {
      await d1
        .prepare("INSERT INTO person (email, first, last, site_admin) VALUES (?, ?, ?, ?)")
        .bind("editor-del@example.com", "Ed", "Itor", 0)
        .all();
      const person = (await d1.prepare("SELECT id FROM person WHERE email = ?").bind("editor-del@example.com").all<{ id: number }>()).results[0];
      await d1.prepare("INSERT INTO permission (tourn, person, tag) VALUES (?, ?, ?)").bind(tourn.id, person.id, "editor").all();
    });
    expect((await call(`/host/tourns/${tourn.id}`, { method: "DELETE", ...asUser("editor-del@example.com") })).status).toBe(403);
    expect((await rows("SELECT id FROM tourn WHERE id = ?", tourn.id)).length).toBe(1);
  });

  it("answers 404 for a missing tournament and a bad id", async () => {
    expect((await call("/host/tourns/999999", { method: "DELETE", ...asUser("owner-del@example.com") })).status).toBe(404);
    expect((await call("/host/tourns/0", { method: "DELETE", ...asUser("owner-del@example.com") })).status).toBe(404);
    expect((await call("/host/tourns/abc", { method: "DELETE", ...asUser("owner-del@example.com") })).status).toBe(404);
  });

  it("never deletes the demo tournament", async () => {
    await call("/host/demo", { method: "POST" });
    const denied = await call(`/host/tourns/${DEMO_TOURN_ID}`, { method: "DELETE", ...asUser("demo.admin@debate-ai.com") });
    expect(denied.status).toBe(403);
    expect(denied.body.detail).toMatch(/demo tournament cannot be deleted/);
    expect((await rows("SELECT id FROM tourn WHERE id = ?", DEMO_TOURN_ID)).length).toBe(1);
  });

  it("leaves another hosted tournament in place", async () => {
    const keep = await createAs("owner-del@example.com", "Keep This Cup");
    const drop = await createAs("owner-del@example.com", "Drop This Cup");
    expect((await call(`/host/tourns/${drop.id}`, { method: "DELETE", ...asUser("owner-del@example.com") })).status).toBe(200);
    expect((await rows("SELECT id FROM tourn WHERE id = ?", keep.id)).length).toBe(1);
    expect((await rows("SELECT id FROM event WHERE tourn = ?", keep.id)).length).toBe(2);
  });
});

describe("canDeleteTournament", () => {
  it("is false for a demo id even when the person could admin it", async () => {
    await call("/host/demo", { method: "POST" });
    const allowed = await runWithTabroomDb(d1, () => canDeleteTournament(90010, DEMO_TOURN_ID));
    expect(allowed).toBe(false);
  });
});
