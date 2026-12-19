// @vitest-environment jsdom
/**
 * @fileoverview The "Other round tools" cross-link row, the counsel-panel
 * reply validation for malformed shapes, and the Standard Judge request's
 * error handling.
 */
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { FLOW_TOOL_LINKS } from "@debate-ai/round/src/round/flow-tool-links";
import { parseCounselPanelAiResponse } from "../src/flow/response-outcome-ai";
import { RoundToolsCrossLinks } from "../src/layout/RoundToolsCrossLinks";
import { buildSpeechJudgeUserPrompt, requestSpeechJudgeDecision } from "../src/round/speech-judge-ai";
import { mount, type Mounted } from "./helpers/mount";

let view: Mounted | null = null;
afterEach(async () => {
  vi.unstubAllGlobals();
  await view?.unmount();
  view = null;
});

describe("RoundToolsCrossLinks", () => {
  it("links to every other round tool, titled with its description, but not the current page", async () => {
    const current = FLOW_TOOL_LINKS[0];
    view = await mount(createElement(RoundToolsCrossLinks, { currentHref: current.href }));
    const nav = view.container.querySelector('nav[aria-label="Other round tools"]')!;
    const anchors = Array.from(nav.querySelectorAll("a"));
    expect(anchors.map((a) => a.textContent)).toEqual(FLOW_TOOL_LINKS.slice(1).map((l) => l.label));
    expect(anchors.map((a) => a.getAttribute("href"))).toEqual(FLOW_TOOL_LINKS.slice(1).map((l) => l.href));
    expect(anchors[0].getAttribute("title")).toBe(FLOW_TOOL_LINKS[1].description);
    expect(nav.textContent).toContain("Other round tools:");
    expect(anchors.some((a) => a.getAttribute("href") === current.href)).toBe(false);
  });

  it("lists every tool on a page that is not one of them", async () => {
    view = await mount(createElement(RoundToolsCrossLinks, { currentHref: "/somewhere-else" }));
    expect(view.container.querySelectorAll("nav a")).toHaveLength(FLOW_TOOL_LINKS.length);
  });
});

describe("parseCounselPanelAiResponse malformed shapes", () => {
  const assessment = {
    rowIndex: 1,
    counselRole: "Policy Counsel",
    likelyResponsePath: "Turn it",
    clashEstimate: "High",
  };
  const wrap = (assessments: unknown[], summary: unknown = "Clash summary") =>
    JSON.stringify({ argumentAssessments: assessments, overallClashSummary: summary });

  it.each([
    ["a JSON scalar", "42"],
    ["JSON null", "null"],
    ["a JSON string", '"hello"'],
    ["a null assessment", wrap([null])],
    ["a non-object assessment", wrap(["row 1"])],
    ["a non-numeric rowIndex", wrap([{ ...assessment, rowIndex: "1" }])],
    ["a non-finite rowIndex", '{"argumentAssessments":[{"rowIndex":1e999,"counselRole":"Policy Counsel","likelyResponsePath":"x","clashEstimate":"y"}],"overallClashSummary":"s"}'],
    ["an unknown counsel role", wrap([{ ...assessment, counselRole: "Referee" }])],
    ["a blank response path", wrap([{ ...assessment, likelyResponsePath: "  " }])],
    ["a missing clash estimate", wrap([{ ...assessment, clashEstimate: undefined }])],
    ["a non-string summary", wrap([assessment], 7)],
    ["a blank summary", wrap([assessment], "   ")],
    ["an empty assessments list", wrap([])],
    ["a non-array assessments value", JSON.stringify({ argumentAssessments: "x", overallClashSummary: "s" })],
  ])("returns null for %s", (_label, raw) => {
    expect(parseCounselPanelAiResponse(raw)).toBeNull();
  });

  it("returns null when the first brace block in surrounding prose is not valid JSON", () => {
    expect(parseCounselPanelAiResponse("Here you go: {not: valid} done")).toBeNull();
  });

  it("trims string fields of a valid reply", () => {
    const result = parseCounselPanelAiResponse(
      wrap([{ ...assessment, likelyResponsePath: "  Turn it  ", clashEstimate: " High " }], "  Summary  "),
    );
    expect(result).toEqual({
      argumentAssessments: [{ ...assessment, likelyResponsePath: "Turn it", clashEstimate: "High" }],
      overallClashSummary: "Summary",
    });
  });
});

describe("Standard Judge request", () => {
  const res = (body: () => Promise<unknown>, ok: boolean, status = 200) => ({ ok, status, json: body });

  it("labels a speech with a blank name by its position", () => {
    const prompt = buildSpeechJudgeUserPrompt([
      { id: "a", name: "  ", side: "aff", text: "Case." },
      { id: "b", name: "1NC", side: "neg", text: "" },
    ]);
    expect(prompt).toContain("### Speech 1: Speech 1 (");
    expect(prompt).toContain("### Speech 2: 1NC (");
    expect(prompt).toContain("[Not provided]");
  });

  it("falls back to the status code when the error body has no message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => res(async () => ({}), false, 502)));
    await expect(requestSpeechJudgeDecision([])).rejects.toThrow("AI judge request failed (502).");
  });

  it("falls back to the status code when the error body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => res(async () => Promise.reject(new Error("bad json")), false, 500)));
    await expect(requestSpeechJudgeDecision([])).rejects.toThrow("AI judge request failed (500).");
  });

  it("falls back to the status code when the error body is null", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => res(async () => null, false, 503)));
    await expect(requestSpeechJudgeDecision([])).rejects.toThrow("AI judge request failed (503).");
  });

  it("rejects a reply without any text", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => res(async () => ({}), true)));
    await expect(requestSpeechJudgeDecision([])).rejects.toThrow("The AI judge returned an empty decision.");
  });

  it("returns the trimmed decision text", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => res(async () => ({ text: "  Aff wins.  " }), true)));
    await expect(requestSpeechJudgeDecision([])).resolves.toBe("Aff wins.");
  });
});
