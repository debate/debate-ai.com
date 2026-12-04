/**
 * Extra pure ballotRules helpers: flight start, deadlines, bias header.
 */
import { describe, expect, it } from "vitest";
import {
  roundStart,
  decisionDeadline,
  ballotHeader,
  isOn,
} from "../vendor/tabroom-build/indexcards/api/services/ballots/ballotRules.js";

const start = new Date("2030-02-01T16:00:00.000Z");

describe("roundStart / decisionDeadline / ballotHeader", () => {
  it("applies flight offsets and decision deadlines", () => {
    const input = {
      round: { type: "prelim", start_time: start },
      timeslot: { start },
      panel: { flight: 2 },
      event: { settings: { flight_offset: "30", prelim_decision_deadline: "60" } },
    };
    expect(roundStart(input as never).getTime()).toBe(start.getTime() + 30 * 60_000);
    expect(decisionDeadline(input as never)?.getTime()).toBe(start.getTime() + 30 * 60_000 + 60 * 60_000);

    const elim = {
      ...input,
      round: { type: "elim", start_time: null },
      event: { settings: { elim_decision_deadline: "0" } },
    };
    expect(decisionDeadline(elim as never)).toBeNull();
  });

  it("throws when neither round nor timeslot has a start", () => {
    expect(() =>
      roundStart({
        round: { start_time: null },
        timeslot: { start: null },
        panel: { flight: 1 },
        event: { settings: {} },
      } as never),
    ).toThrow(/no start/i);
  });

  it("picks bias / NSDA ballot headers", () => {
    expect(
      ballotHeader({
        tourn: { start, settings: { bias_statement: "<p>Bias notice</p>" } },
        site: {},
      } as never),
    ).toContain("Bias");

    expect(
      ballotHeader({
        tourn: { start, settings: { nsda_nats: "1" } },
        site: { nsda_district_ballot_header: "<p>NSDA</p>" },
      } as never),
    ).toContain("NSDA");

    expect(
      ballotHeader({
        tourn: { start: new Date("2010-01-01"), settings: {} },
        site: { bias_statement: "<p>Old default</p>" },
      } as never),
    ).toBeNull();

    expect(isOn("1")).toBe(true);
  });
});
