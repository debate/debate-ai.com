/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import {
  readNsdaPotentialVotes,
  setNsdaPotentialVote,
  writeNsdaPotentialVotes,
} from "../../../src/components/admin/topics/nsda-potential-votes";

describe("nsda-potential-votes", () => {
  it("toggles up/down and clears on a second click", () => {
    let votes = setNsdaPotentialVote({}, "np_1", "up");
    expect(votes).toEqual({ np_1: "up" });
    votes = setNsdaPotentialVote(votes, "np_1", "down");
    expect(votes).toEqual({ np_1: "down" });
    votes = setNsdaPotentialVote(votes, "np_1", "down");
    expect(votes).toEqual({});
  });

  it("round-trips through localStorage", () => {
    writeNsdaPotentialVotes({ np_a: "up", np_b: "down" });
    expect(readNsdaPotentialVotes()).toEqual({ np_a: "up", np_b: "down" });
  });
});
