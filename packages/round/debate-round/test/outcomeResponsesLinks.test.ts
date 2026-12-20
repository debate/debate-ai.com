import { describe, expect, it } from "vite-plus/test";
import {
  buildOutcomeResponsesOpenHref,
  matchesOutcomeResponsesLink,
  parseOutcomeResponsesScope,
  parseOutcomeResponsesSpeech,
  withoutOutcomeResponsesParam,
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

  it("adds the speech whose dialog opens, upper-cased and encoded", () => {
    expect(buildOutcomeResponsesOpenHref({ kind: "round", id: 3 }, "1ac")).toBe("/debate?roundId=3&outcomeResponses=1AC");
    expect(buildOutcomeResponsesOpenHref({ kind: "flow", id: 7 }, "Final Focus")).toBe(
      "/debate?flowId=7&outcomeResponses=FINAL%20FOCUS",
    );
  });

  it("leaves the speech off when it isn't a usable speech name", () => {
    for (const speech of [null, undefined, "", "  ", "1AC&roundId=4", "round-3"]) {
      expect(buildOutcomeResponsesOpenHref({ kind: "round", id: 3 }, speech)).toBe("/debate?roundId=3");
    }
  });
});

describe("parseOutcomeResponsesSpeech", () => {
  it("reads a speech name, or the speech out of a run id", () => {
    expect(parseOutcomeResponsesSpeech(" 2nr ")).toBe("2NR");
    expect(parseOutcomeResponsesSpeech(outcomeResponsesId("round-3", "1ac"))).toBe("1AC");
    expect(parseOutcomeResponsesSpeech("flow-7:Second Rebuttal")).toBe("SECOND REBUTTAL");
    expect(parseOutcomeResponsesSpeech("CX-1/2")).toBe("CX-1/2");
  });

  it("rejects non-strings, blanks, bare scopes and names that could smuggle params", () => {
    for (const value of [undefined, null, 7, {}, "", "round-3:", "round-3", "flow-9", "-1AC", "1AC&x=1", "1AC?", "a".repeat(33)]) {
      expect(parseOutcomeResponsesSpeech(value), JSON.stringify(value) ?? "undefined").toBeNull();
    }
  });
});

describe("matchesOutcomeResponsesLink", () => {
  it("matches the linked speech in the linked round or flow, in any case", () => {
    expect(matchesOutcomeResponsesLink("?roundId=3&outcomeResponses=1AC", "round-3", "1AC")).toBe(true);
    expect(matchesOutcomeResponsesLink("?roundId=3&outcomeResponses=1ac", "round-3", "1Ac")).toBe(true);
    expect(matchesOutcomeResponsesLink("flowId=7&outcomeResponses=FINAL%20FOCUS", "flow-7", "Final Focus")).toBe(true);
  });

  it("doesn't match another speech, another or unselected round or flow, or a link without the param", () => {
    expect(matchesOutcomeResponsesLink("?roundId=3&outcomeResponses=1AC", "round-3", "1NC")).toBe(false);
    expect(matchesOutcomeResponsesLink("?roundId=3&outcomeResponses=1AC", "round-4", "1AC")).toBe(false);
    expect(matchesOutcomeResponsesLink("?roundId=3&outcomeResponses=1AC", "flow-3", "1AC")).toBe(false);
    expect(matchesOutcomeResponsesLink("?roundId=3&outcomeResponses=1AC", null, "1AC")).toBe(false);
    expect(matchesOutcomeResponsesLink("?roundId=3", "round-3", "1AC")).toBe(false);
    expect(matchesOutcomeResponsesLink("?roundId=3x&outcomeResponses=1AC", "round-3", "1AC")).toBe(false);
    expect(matchesOutcomeResponsesLink("?outcomeResponses=1AC", "round-3", "1AC")).toBe(false);
    expect(matchesOutcomeResponsesLink("?roundId=3&outcomeResponses=", "round-3", "")).toBe(false);
  });
});

describe("withoutOutcomeResponsesParam", () => {
  it("drops only the outcomeResponses param, keeping the rest and the hash", () => {
    expect(withoutOutcomeResponsesParam("https://debate-ai.com/debate?roundId=3&outcomeResponses=1AC#x")).toBe(
      "/debate?roundId=3#x",
    );
    expect(withoutOutcomeResponsesParam("/debate?outcomeResponses=1AC")).toBe("/debate");
    expect(withoutOutcomeResponsesParam("/debate?flowId=7")).toBe("/debate?flowId=7");
  });
});
