/**
 * inviteController getRound / getSections aggregation with stubbed SQL.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const executeQueue: Array<{ rows: unknown[] }> = [];

vi.mock("kysely", () => {
  const sql = (..._args: unknown[]) => ({
    execute: async () => executeQueue.shift() ?? { rows: [] },
  });
  return { sql };
});

vi.mock("../vendor/tabroom-build/indexcards/api/data/database.js", () => ({ db: {} }));

import {
  getRound,
  getSections,
} from "../vendor/tabroom-build/indexcards/api/controllers/pages/invite/inviteController.js";

describe("invite getRound / getSections", () => {
  beforeEach(() => {
    executeQueue.length = 0;
  });

  it("returns undefined when the round is missing", async () => {
    executeQueue.push({ rows: [] });
    expect(await getRound(1)).toBeUndefined();
  });

  it("maps round settings and event labels", async () => {
    executeQueue.push({
      rows: [
        {
          id: 20,
          name: "1",
          label: "Round 1",
          tag: "prelim",
          published: 1,
          post_primary: 3,
          post_secondary: 3,
          startTime: "2030-02-01T16:00:00.000Z",
          timeslotStartTime: "2030-02-01T16:00:00.000Z",
          flighted: 1,
          motionPublished: 1,
          motion: "Resolved: AI debates.",
          includeRoomNotes: 1,
          useNormalRooms: 1,
          eventId: 10,
          eventName: "LD",
          eventTag: "debate",
          eventAbbr: "LD",
          tournId: 1,
          pods: null,
          noSideConstraints: null,
          sidelockElims: null,
          affLabel: "Aff",
          negLabel: "Neg",
          showSectionLetters: "1",
          onlineMode: "0",
          onlinePublic: null,
          elimDecisionDeadline: null,
          prelimDecisionDeadline: "60",
          noJudgeCodes: null,
        },
      ],
    });
    const round = await getRound(20);
    expect(round).toMatchObject({
      id: 20,
      name: "1",
      published: "full",
      post_primary: "public",
      tag: "prelim",
      decisionDeadline: "60",
      eventAbbr: "LD",
      motion: "Resolved: AI debates.",
    });
    expect((round as { flighted?: unknown }).flighted).toBeUndefined();
  });

  it("maps other publish levels and elim tags", async () => {
    for (const [published, expectPublished] of [
      [2, "noJudges"],
      [3, "entryList"],
      [5, "chambers"],
    ] as const) {
      executeQueue.push({
        rows: [
          {
            id: 21,
            name: "6",
            label: "",
            tag: "final",
            published,
            post_primary: 1,
            post_secondary: 1,
            startTime: null,
            timeslotStartTime: "2030-02-01T18:00:00.000Z",
            flighted: 2,
            motionPublished: 0,
            motion: "secret",
            includeRoomNotes: null,
            useNormalRooms: null,
            eventId: 10,
            eventName: "LD",
            eventTag: "debate",
            eventAbbr: "LD",
            tournId: 1,
            pods: null,
            noSideConstraints: null,
            sidelockElims: null,
            affLabel: null,
            negLabel: null,
            showSectionLetters: null,
            onlineMode: null,
            onlinePublic: null,
            elimDecisionDeadline: "45",
            prelimDecisionDeadline: null,
            noJudgeCodes: null,
          },
        ],
      });
      const round = (await getRound(21)) as Record<string, unknown>;
      expect(round.published).toBe(expectPublished);
      expect(round.tag).toBe("elim");
      expect(round.startTime).toBe("2030-02-01T18:00:00.000Z");
      expect(round.motion).toBeUndefined();
      expect(round.decisionDeadline).toBe("45");
    }

    executeQueue.push({
      rows: [
        {
          id: 22,
          name: "1",
          label: "R1",
          tag: "prelim",
          published: 9,
          post_primary: 3,
          post_secondary: 3,
          startTime: "2030-02-01T16:00:00.000Z",
          timeslotStartTime: "2030-02-01T16:00:00.000Z",
          flighted: 1,
          motionPublished: 1,
          motion: "x",
          includeRoomNotes: null,
          useNormalRooms: null,
          eventId: 10,
          eventName: "LD",
          eventTag: "debate",
          eventAbbr: "LD",
          tournId: 1,
          pods: null,
          noSideConstraints: null,
          sidelockElims: null,
          affLabel: null,
          negLabel: null,
          showSectionLetters: null,
          onlineMode: null,
          onlinePublic: null,
          elimDecisionDeadline: null,
          prelimDecisionDeadline: null,
          noJudgeCodes: null,
        },
      ],
    });
    expect(await getRound(22)).toBeUndefined();
  });

  it("builds section maps for a round", async () => {
    executeQueue.push({
      rows: [
        {
          sectionId: 50,
          sectionLetter: "A",
          sectionBye: 0,
          flight: 1,
          roomId: 3,
          roomName: "A1",
          roomUrl: null,
          entryId: 1,
          entryCode: "AffA",
          entryName: "Ada",
          side: 1,
          speakerorder: 1,
          ballotBye: 0,
          ballotForfeit: 0,
          judgeId: 40,
          judgeFirst: "Pat",
          judgeLast: "Judge",
          judgeCode: "J1",
        },
      ],
    });
    const sections = await getSections(20);
    expect(sections).toBeTruthy();
  });
});
