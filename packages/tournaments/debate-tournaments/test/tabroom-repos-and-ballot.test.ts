/**
 * Direct coverage of vendored Tabroom repos and ballot loaders against the
 * same SQLite D1 the route tests use. The host actor only grants tournament
 * permissions, so the ballot HTTP routes 403 before the controller runs;
 * calling the loaders and controllers under `runWithTabroomDb` is what
 * actually executes those lines.
 */
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { applyTabroomSchema, applySqlFile, createSqliteD1, pkgPath } from "./helpers/sqlite-d1";
import { runWithTabroomDb } from "../src/db/runtime";
import { getTabroomKysely } from "../src/db/runtime";

import panelRepo from "@debate-ai/tabroom/indexcards/api/repos/panelRepo.js";
import ballotRepo from "@debate-ai/tabroom/indexcards/api/repos/ballotRepo.js";
import scoreRepo from "@debate-ai/tabroom/indexcards/api/repos/scoreRepo.js";
import entryRepo from "@debate-ai/tabroom/indexcards/api/repos/entryRepo.js";
import judgeRepo from "@debate-ai/tabroom/indexcards/api/repos/judgeRepo.js";
import studentRepo from "@debate-ai/tabroom/indexcards/api/repos/studentRepo.js";
import circuitRepo from "@debate-ai/tabroom/indexcards/api/repos/circuitRepo.js";
import roomRepo from "@debate-ai/tabroom/indexcards/api/repos/roomRepo.js";
import protocolRepo from "@debate-ai/tabroom/indexcards/api/repos/protocolRepo.js";
import categoryRepo from "@debate-ai/tabroom/indexcards/api/repos/categoryRepo.js";
import schoolRepo from "@debate-ai/tabroom/indexcards/api/repos/schoolRepo.js";
import timeslotRepo from "@debate-ai/tabroom/indexcards/api/repos/timeslotRepo.js";
import personRepo from "@debate-ai/tabroom/indexcards/api/repos/personRepo.js";
import quizRepo from "@debate-ai/tabroom/indexcards/api/repos/quizRepo.js";
import tabroomRepo from "@debate-ai/tabroom/indexcards/api/repos/tabroomRepo.js";
import topicRepo from "@debate-ai/tabroom/indexcards/api/repos/topicRepo.js";
import chapterJudgeRepo from "@debate-ai/tabroom/indexcards/api/repos/chapterJudgeRepo.js";
import tournRepo from "@debate-ai/tabroom/indexcards/api/repos/tournRepo.js";
import { getResultSet, getResultSets } from "@debate-ai/tabroom/indexcards/api/repos/resultSetRepo.js";
import { summon } from "@debate-ai/tabroom/indexcards/api/repos/utils/summon.js";
import { loadBallotInputs } from "@debate-ai/tabroom/indexcards/api/services/ballots/loadBallotInputs.js";
import {
  getBallotContext,
  getBallotStatus,
  startBallot,
} from "@debate-ai/tabroom/indexcards/api/controllers/rest/judges/panels/ballotController.js";
import timeslotsController from "@debate-ai/tabroom/indexcards/api/controllers/tab/timeslotsController.js";
import categoryController from "@debate-ai/tabroom/indexcards/api/controllers/tab/categoryController.js";

const d1 = createSqliteD1();

beforeAll(() => {
  applyTabroomSchema(d1);
  applySqlFile(d1, pkgPath("test/fixtures/tournament.sql"));
  d1.raw.exec(`
    INSERT INTO person (id, email, first, last) VALUES (901, 'judge@example.com', 'Pat', 'Judge');
    INSERT INTO judge (id, first, last, category, school, person, code)
      VALUES (40, 'Pat', 'Judge', 10, 200, 901, 'PJ');
    UPDATE ballot SET judge = 40, chair = 1 WHERE id = 700;
    UPDATE ballot SET judge = 40 WHERE id = 701;
    INSERT INTO site (id, name, online) VALUES (70, 'Lowell High', 0);
    INSERT INTO tourn_site (tourn, site) VALUES (1, 70);
    INSERT INTO room (id, name, site, deleted, inactive) VALUES (71, 'Room 12', 70, 0, 0);
    UPDATE panel SET room = 71 WHERE id = 600;
    INSERT INTO protocol (id, name, tourn) VALUES (80, 'Standard', 1);
    UPDATE round SET protocol = 80 WHERE id = 500;
    INSERT INTO tiebreak (id, protocol, name) VALUES (81, 80, 'Win-loss');
    INSERT INTO circuit (id, name, abbr, active, state, country) VALUES (50, 'Bay Circuit', 'BAY', 1, 'CA', 'US');
    INSERT INTO chapter (id, name, state) VALUES (20, 'Lowell', 'CA');
    INSERT INTO student (id, first, last, chapter, grad_year) VALUES (30, 'Alex', 'Brown', 20, 2028);
    INSERT INTO entry_student (entry, student) VALUES (300, 30);
    INSERT INTO chapter_judge (id, first, last, chapter) VALUES (41, 'Pat', 'Judge', 20);
    INSERT INTO quiz (id, person, tag, label, sitewide, hidden, approval, show_answers, admin_only)
      VALUES (1, 901, 'rules', 'Rules quiz', 1, 0, 1, 0, 0);
    INSERT INTO topic (id, tag, topic_text) VALUES (5, 'ld', 'Resolved: robots');
    INSERT INTO tabroom_setting (tag, value, value_text) VALUES ('bias_statement', 'text', 'Be kind');
  `);
});

function mockRes() {
  const res: {
    statusCode: number;
    body: unknown;
    status: (code: number) => typeof res;
    json: (body: unknown) => typeof res;
    type: () => typeof res;
  } = {
    statusCode: 0,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    type() {
      return this;
    },
  };
  return res;
}

async function withDb<T>(fn: () => Promise<T>): Promise<T> {
  return runWithTabroomDb(d1, fn);
}

describe("vendored repos on D1", () => {
  it("reads panels, ballots, scores, entries and students", async () => {
    await withDb(async () => {
      const db = getTabroomKysely();
      const panel = await panelRepo.getPanel(db, 600, { settings: true });
      expect(panel?.id).toBe(600);
      expect(await panelRepo.getPanels(db, { round: 500 })).toHaveLength(1);
      expect(await panelRepo.getMeetings(db, 600)).toEqual(expect.any(Array));
      expect(await panelRepo.getDoubledEntries(db, 600)).toEqual([]);
      expect(await panelRepo.getPanelJudges(db, 600)).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 40 })]),
      );
      expect(await panelRepo.getPanelTourn(db, 600)).toBeTruthy();

      expect(await ballotRepo.getBallot(db, 700)).toMatchObject({ id: 700 });
      expect(await ballotRepo.getBallots(db, { judge: 40, panel: 600 })).toHaveLength(2);

      expect(await entryRepo.getEntry(db, 300, { settings: ["ballot_notes"] })).toMatchObject({ id: 300 });
      expect(await entryRepo.getEntries(db, { ids: [300, 301] })).toHaveLength(2);
      expect(await entryRepo.getEntryStudents(db, [300])).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 30 })]),
      );

      expect(await studentRepo.getStudent(db, 30)).toMatchObject({ first: "Alex" });
      expect(await studentRepo.getStudents(db, { limit: 5 })).not.toHaveLength(0);
      expect(await studentRepo.unlinkedSearch(db, { first: "Alex", last: "Brown" })).toEqual(
        expect.arrayContaining([expect.objectContaining({ first: "Alex" })]),
      );
    });
  });

  it("reads judges, circuits, rooms, protocols, schools and people", async () => {
    await withDb(async () => {
      const db = getTabroomKysely();
      expect(await judgeRepo.getJudge(db, 40, { settings: true })).toMatchObject({ id: 40 });
      expect(await judgeRepo.getJudges(db, { person: 901 })).toHaveLength(1);
      expect(await judgeRepo.unlinkedSearch(db, { first: "No", last: "Body" })).toEqual([]);

      expect(await circuitRepo.getCircuit(db, 50, { active: true, settings: true })).toMatchObject({ id: 50 });
      expect(await circuitRepo.getCircuits(db, { active: true })).not.toHaveLength(0);

      expect(await roomRepo.getRoom(db, 71, { site: 70, tourn: 1 })).toMatchObject({ name: "Room 12" });
      expect(await roomRepo.getRooms(db, { site: 70, tourn: 1 })).toHaveLength(1);

      expect(await protocolRepo.getProtocol(db, 80)).toMatchObject({ id: 80 });
      expect(await protocolRepo.getProtocols(db, { roundId: 500 })).not.toHaveLength(0);

      expect(await categoryRepo.getCategory(db, 10, { settings: true })).toMatchObject({ id: 10 });
      expect(await schoolRepo.getSchool(db, 200)).toMatchObject({ id: 200 });
      expect(await schoolRepo.getSchools(db, { tourn: 1 })).not.toHaveLength(0);

      expect(await timeslotRepo.getTimeslot(db, 400)).toMatchObject({ id: 400 });
      expect(await timeslotRepo.getTimeslots(db, 1)).toHaveLength(1);

      expect(await personRepo.getPerson(db, 901, { settings: true })).toMatchObject({ id: 901 });
      expect(await quizRepo.getQuizzes(db, { publicOnly: true })).not.toHaveLength(0);
      expect(await tabroomRepo.getSettings(db, ["bias_statement"])).toEqual(
        expect.arrayContaining([expect.objectContaining({ tag: "bias_statement" })]),
      );
      expect(await topicRepo.getTopic(db, 5)).toMatchObject({ id: 5 });
      expect(await chapterJudgeRepo.getChapterJudge(db, 41)).toMatchObject({ id: 41 });
      expect(await chapterJudgeRepo.unlinkedSearch(db, { first: "Pat", last: "Judge" })).not.toHaveLength(0);

      expect(await tournRepo.getTourn(db, 1, { settings: true })).toMatchObject({ id: 1 });
      expect(await tournRepo.getTourns(db, { unpublished: true })).toHaveLength(2);
      expect(await tournRepo.getTourns(db, { hasPublishedResults: true })).not.toHaveLength(0);

      const resultSets = await getResultSets({ tournId: 1 });
      expect(Object.keys(resultSets).length).toBeGreaterThan(0);
      expect(await getResultSet({ tournId: 1, resultSetId: 800 })).toBeTruthy();
    });
  });

  it("creates and deletes scores, and summons a settings-bearing row", async () => {
    await withDb(async () => {
      const db = getTabroomKysely();
      expect(await scoreRepo.createScores(db, [])).toEqual([]);
      const created = await scoreRepo.createScore(db, { ballot: 700, tag: "winloss", value: 1 });
      expect(created?.id).toBeTruthy();
      expect(await scoreRepo.getScore(db, created!.id)).toMatchObject({ tag: "winloss" });
      expect(await scoreRepo.getScores(db, { ballots: [700], winloss: true })).not.toHaveLength(0);
      await scoreRepo.updateScore(db, created!.id, { value: 0 });
      expect(await scoreRepo.deleteScores(db, { ballots: [], tags: ["winloss"] })).toBe(false);
      expect(await scoreRepo.deleteScores(db, { ballots: [700], tags: ["winloss"] })).toBe(true);

      expect(await summon(db, "tourn", "")).toBeUndefined();
      expect(await summon(db, "tourn", 999)).toBeUndefined();
      const tourn = await summon(db, "tourn", 1);
      expect(tourn).toMatchObject({ id: 1, table: "tourn" });
    });
  });
});

describe("ballot loaders and controllers", () => {
  it("loads ballot inputs and 404s a missing panel", async () => {
    await withDb(async () => {
      const db = getTabroomKysely();
      expect(await loadBallotInputs(db, 40, 9999)).toBeUndefined();
      const inputs = await loadBallotInputs(db, 40, 600);
      expect(inputs?.panel.id).toBe(600);
      expect(inputs?.judge.id).toBe(40);
      expect(inputs?.room?.name).toBe("Room 12");
    });
  });

  it("renders ballot context and status, and marks the ballot started", async () => {
    await withDb(async () => {
      const db = getTabroomKysely();
      const req = {
        params: { judgeId: "40", panelId: "600" },
        person: { id: 901, first: "Pat", last: "Judge", email: "judge@example.com" },
        db,
        query: {},
      };

      const missing = mockRes();
      await getBallotContext({ ...req, params: { judgeId: "40", panelId: "9999" } } as never, missing as never);
      expect(missing.statusCode).toBe(404);

      const context = mockRes();
      await getBallotContext(req as never, context as never);
      expect(context.statusCode).toBe(200);
      expect(context.body).toMatchObject({
        eventType: "debate",
        Judge: { code: "PJ", first: "Pat", last: "Judge" },
        Tourn: { id: 1 },
        Event: { abbr: "LD" },
        Round: { id: 500 },
      });

      const started = mockRes();
      await startBallot(req as never, started as never);
      expect(started.statusCode).toBe(200);

      const status = mockRes();
      await getBallotStatus(req as never, status as never);
      expect(status.statusCode).toBe(200);

      const timeslot = mockRes();
      await timeslotsController.getTimeslot(
        { params: { tournId: "1", timeslotId: "400" } } as never,
        timeslot as never,
      );
      expect(timeslot.statusCode).toBe(0);
      expect(timeslot.body).toMatchObject({ id: 400 });

      const missingSlot = mockRes();
      await timeslotsController.getTimeslot(
        { params: { tournId: "1", timeslotId: "999" } } as never,
        missingSlot as never,
      );
      expect(missingSlot.statusCode).toBe(404);

      const category = mockRes();
      await categoryController.getCategory(
        { params: { tournId: "1", categoryId: "10" } } as never,
        category as never,
      );
      expect(category.body).toMatchObject({ id: 10 });
    });
  });
});
