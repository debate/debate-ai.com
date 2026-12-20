import { describe, expect, it } from "vite-plus/test";
import {
  buildOutcomeResponsesOpenHref,
  parseOutcomeResponsesScope,
} from "../src/state/outcomeResponsesLinks";
import { outcomeResponsesId } from "../src/state/outcomeResponsesHistory";
import { speechDocLinkScope } from "../src/state/speechDocLinks";

describe("parseOutcomeResponsesScope", () => {
  it("reads a round or flow scope", () => {
    expect(parseOutcomeResponsesScope("round-1733500000000")).toEqual({
      kind: "round",
      id: 1733500000000,
    });
    expect(parseOutcomeResponsesScope(" flow-42 ")).toEqual({ kind: "flow", id: 42 });
  });

  it("reads the scope out of a run id, which is the scope plus the speech", () => {
    const roundScoped = outcomeResponsesId(speechDocLinkScope({ id: 7, roundId: 3 })!, "1ac");
    expect(roundScoped).toBe("round-3:1AC");
    expect(parseOutcomeResponsesScope(roundScoped)).toEqual({ kind: "round", id: 3 });
    expect(
      parseOutcomeResponsesScope(outcomeResponsesId(speechDocLinkScope({ id: 7 })!, "2NR")),
    ).toEqual({ kind: "flow", id: 7 });
  });

  it("rejects anything that isn't a round or flow named by a positive safe integer", () => {
    for (const value of [
      undefined,
      null,
      42,
      { kind: "round", id: 1 },
      "",
      "round-",
      "round-0",
      "round--3",
      "round-1.5",
      "round-1e3",
      "round-12abc",
      "round-99999999999999999",
      "doc-5",
      "ROUND-5",
      "round-5&flowId=2",
      "round-5:x:1AC",
      "round-9999999999999999",
      "round-5 :1AC",
    ]) {
      expect(parseOutcomeResponsesScope(value), JSON.stringify(value) ?? "undefined").toBeNull();
    }
  });
});

describe("buildOutcomeResponsesOpenHref", () => {
  it("opens the round for a round-scoped run and the flow for a flow-scoped one", () => {
    expect(buildOutcomeResponsesOpenHref({ kind: "round", id: 3 })).toBe("/debate?roundId=3");
    expect(buildOutcomeResponsesOpenHref({ kind: "flow", id: 7 })).toBe("/debate?flowId=7");
  });
});
