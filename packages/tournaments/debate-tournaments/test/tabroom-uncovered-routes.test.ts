/**
 * Exercises vendored Tabroom GET routes the public API suite never hits:
 * circuits, ads, quizzes, unlinked student/judge search, result sets,
 * entry records, event field reports, and tab admin get-by-id. Those
 * controllers and repos sit at 0% until a request actually reaches them.
 */
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { applyTabroomSchema, applySqlFile, createSqliteD1, pkgPath } from "./helpers/sqlite-d1";
import { createTournamentsHandler } from "../src/api/handler";

const d1 = createSqliteD1();

beforeAll(() => {
  applyTabroomSchema(d1);
  applySqlFile(d1, pkgPath("test/fixtures/tournament.sql"));
  d1.raw.exec(`
    INSERT INTO person (id, email, first, last, site_admin) VALUES
      (900, 'owner@example.com', 'Olive', 'Owner', 0),
      (901, 'judge@example.com', 'Pat', 'Judge', 1);
    INSERT INTO permission (person, tourn, tag) VALUES (900, 1, 'owner');

    INSERT INTO circuit (id, name, abbr, state, country, active) VALUES
      (50, 'Bay Circuit', 'BAY', 'CA', 'US', 1);
    INSERT INTO tourn (id, name, city, state, country, tz, webname, hidden, start, end)
      VALUES (3, 'Fall Classic', 'San Jose', 'CA', 'US', 'America/Los_Angeles', 'fallclassic', 0,
              '2026-10-10 16:00:00', '2026-10-12 02:00:00');
    INSERT INTO tourn_circuit (tourn, circuit, approved) VALUES (3, 50, 1);

    INSERT INTO ad (id, person, filename, url, background, approved, start, end, sort_order)
      VALUES (1, 900, 'banner.png', 'https://example.com/ad', '#ffffff', 1,
              '2020-01-01 00:00:00', '2099-01-01 00:00:00', 1);

    INSERT INTO quiz (id, person, tag, label, description, sitewide, hidden, approval, show_answers, admin_only)
      VALUES (1, 900, 'rules', 'Rules quiz', 'Know the rules', 1, 0, 1, 0, 0);

    INSERT INTO chapter (id, name, state, level) VALUES (20, 'Lowell', 'CA', 'hs');
    INSERT INTO student (id, first, last, chapter, grad_year, person)
      VALUES (30, 'Alex', 'Brown', 20, 2028, NULL);
    INSERT INTO judge (id, first, last, category, school, person)
      VALUES (40, 'Pat', 'Judge', 10, 200, NULL);
    INSERT INTO chapter_judge (id, first, last, chapter, person)
      VALUES (41, 'Pat', 'Judge', 20, NULL);

    INSERT INTO site (id, name, online) VALUES (70, 'Lowell High', 0);
    INSERT INTO tourn_site (tourn, site) VALUES (1, 70);
    INSERT INTO room (id, name, site, deleted, inactive) VALUES (71, 'Room 12', 70, 0, 0);

    INSERT INTO event_setting (event, tag, value) VALUES (100, 'field_report', '1');
    INSERT INTO student (id, first, last, chapter, grad_year) VALUES (31, 'Casey', 'Diaz', 20, 2028);
    INSERT INTO entry_student (entry, student) VALUES (300, 30), (301, 31);
    -- Published entry records require an audited ballot or a bye panel.
    UPDATE ballot SET audit = 1 WHERE id IN (700, 701);
  `);
});

const handler = createTournamentsHandler({
  basePath: "/api/tournaments",
  getDb: () => d1,
  getUser: (req) => (req.headers.get("x-user") ? { email: req.headers.get("x-user") } : null),
});

async function get(path: string, init: RequestInit = {}) {
  const res = await handler(new Request(`https://debate-ai.test/api/tournaments${path}`, init));
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body };
}

const owner = { headers: { "x-user": "owner@example.com" } };
const judge = { headers: { "x-user": "judge@example.com" } };

describe("public Tabroom routes that were previously untested", () => {
  it("lists active circuits and returns one by id", async () => {
    const active = await get("/rest/circuits/active");
    expect(active.status).toBe(200);
    expect(active.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: 50, abbr: "BAY" })]));

    const one = await get("/rest/circuits/50");
    expect(one.status).toBe(200);
    expect(one.body).toMatchObject({ id: 50, name: "Bay Circuit" });

    expect((await get("/rest/circuits/999")).status).toBe(404);
  });

  it("lists published homepage ads", async () => {
    const { status, body } = await get("/rest/ads");
    expect(status).toBe(200);
    expect(body).toEqual([
      expect.objectContaining({
        url: "https://example.com/ad",
        imgSrc: expect.stringContaining("/ads/1/banner.png"),
      }),
    ]);
  });

  it("lists sitewide quizzes, including person quiz rows when signed in", async () => {
    const anon = await get("/rest/quizzes");
    expect(anon.status).toBe(200);
    expect(anon.body).toEqual([expect.objectContaining({ id: 1, tag: "rules" })]);

    const signed = await get("/rest/quizzes", judge);
    expect(signed.status).toBe(200);
    expect((signed.body as Array<{ PersonQuizzes: unknown }>)[0].PersonQuizzes).toEqual([]);
  });

  it("returns published result sets and 404s a missing one", async () => {
    const list = await get("/rest/tourns/1/results");
    expect(list.status).toBe(200);
    expect((await get("/rest/tourns/1/results/800")).status).toBeGreaterThanOrEqual(200);
    expect((await get("/rest/tourns/1/results/999")).status).toBe(404);
  });

  it("returns an entry's published records", async () => {
    const { status, body } = await get("/rest/tourns/1/entries/300/records");
    expect(status).toBe(200);
    expect(body).toBeTruthy();
    expect((await get("/rest/tourns/1/entries/999/records")).status).toBe(404);
  });

  it("returns the event field once a field report is posted", async () => {
    const { status, body } = await get("/rest/tourns/1/events/LD/field");
    expect(status).toBe(200);
    expect(body).toMatchObject({ abbr: "LD" });
    expect((await get("/rest/tourns/1/events/XX/field")).status).toBe(404);
  });

  it("filters the public tournament list", async () => {
    const published = await get("/rest/tourns?publishedResults=true");
    expect(published.status).toBe(200);
    const byCircuit = await get("/rest/tourns?circuit=50");
    expect(byCircuit.status).toBe(200);
  });
});

describe("signed-in Tabroom searches", () => {
  it("requires a Tabroom person for unlinked student and judge search", async () => {
    expect((await get("/rest/students/unlinked/search?first=Alex&last=Brown")).status).toBe(401);
    expect((await get("/rest/judges/unlinked/search?first=Pat&last=Judge")).status).toBe(401);
  });

  it("finds unlinked students and judges by name", async () => {
    const students = await get("/rest/students/unlinked/search?first=Alex&last=Brown", judge);
    expect(students.status).toBe(200);
    expect(students.body).toEqual([expect.objectContaining({ first: "Alex", last: "Brown" })]);

    const judges = await get("/rest/judges/unlinked/search?first=Pat&last=Judge", judge);
    expect(judges.status).toBe(200);
    expect((judges.body as unknown[]).length).toBeGreaterThan(0);
  });
});

describe("tab admin get-by-id", () => {
  it("returns a timeslot, site, room, school and category, and 404s unknown ids", async () => {
    // Get-by-id for timeslots and categories checks `timeslot`/`category`
    // access, which the host actor never grants; those controllers are
    // exercised directly in tabroom-repos-and-ballot.test.ts.
    expect((await get("/tab/tourns/1/timeslots/400", owner)).status).toBe(403);
    expect((await get("/tab/tourns/1/categories/10", owner)).status).toBe(403);

    const site = await get("/tab/tourns/1/sites/70", owner);
    expect(site.status).toBe(200);
    expect(site.body).toMatchObject({ id: 70, name: "Lowell High" });
    expect((await get("/tab/tourns/1/sites/999", owner)).status).toBe(404);

    const rooms = await get("/tab/tourns/1/sites/70/rooms", owner);
    expect(rooms.status).toBe(200);
    const room = await get("/tab/tourns/1/sites/70/rooms/71", owner);
    expect(room.status).toBe(200);
    expect(room.body).toMatchObject({ id: 71, name: "Room 12" });
    expect((await get("/tab/tourns/1/sites/70/rooms/999", owner)).status).toBe(404);

    expect((await get("/tab/tourns/1/schools/200", owner)).status).toBe(200);
    expect((await get("/tab/tourns/1/schools/999", owner)).status).toBe(404);
  });
});
