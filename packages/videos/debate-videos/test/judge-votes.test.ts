/**
 * @fileoverview `judgeVotes`: majority / squirrel sides from a panel list.
 */
import { describe, expect, it } from "vite-plus/test";
import { judgeVotes } from "../src/components/videos/watch/JudgeVotes";

describe("judgeVotes", () => {
  it("reads trailing stars or a squirrels list, and leaves sides unknown without a winner", () => {
    expect(judgeVotes("A, B*, C", null, false)).toEqual([
      { name: "A", squirreled: false, side: "neg" },
      { name: "B", squirreled: true, side: "aff" },
      { name: "C", squirreled: false, side: "neg" },
    ]);
    expect(judgeVotes("A, B", "b", true).map((v) => v.side)).toEqual(["aff", "neg"]);
    expect(judgeVotes("A", "", null)).toEqual([{ name: "A", squirreled: false, side: null }]);
    expect(judgeVotes(null, null, true)).toEqual([]);
  });

  it("treats a leading YouTube-style * as a squirrel marker", () => {
    expect(judgeVotes("Smith, Jones, *Lee", null, true)).toEqual([
      { name: "Smith", squirreled: false, side: "aff" },
      { name: "Jones", squirreled: false, side: "aff" },
      { name: "Lee", squirreled: true, side: "neg" },
    ]);
  });
});
