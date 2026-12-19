import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const llm = vi.hoisted(() => ({
  configured: true,
  reply: "  an answer  ",
  callLlm: vi.fn(),
}));

vi.mock("../src/editor/ai/llm", () => ({
  aiConfigured: () => llm.configured,
  activeApiKey: () => "key-123",
  resolveAiModel: () => "model-x",
  callLlm: async (req: unknown) => {
    llm.callLlm(req);
    return { text: llm.reply };
  },
}));

import {
  FIND_CARD_FLAWS_PROMPT,
  MAX_CARD_AI_CHARS,
  requestSiteCardAi,
  runCardAi,
  SUMMARIZE_CARD_PROMPT,
} from "../src/editor/card-ai-client";

describe("card AI client", () => {
  beforeEach(() => {
    llm.configured = true;
    llm.reply = "  an answer  ";
    llm.callLlm.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("uses the user's own key for a summary and for flaws, trimming the reply", async () => {
    expect(await runCardAi("summary", "card text", "tag")).toBe("an answer");
    expect(llm.callLlm).toHaveBeenLastCalledWith(
      expect.objectContaining({ apiKey: "key-123", model: "model-x", system: SUMMARIZE_CARD_PROMPT }),
    );
    await runCardAi("flaws", "x".repeat(MAX_CARD_AI_CHARS + 50), "tag");
    const req = llm.callLlm.mock.calls.at(-1)![0] as { system: string; messages: { content: string }[] };
    expect(req.system).toBe(FIND_CARD_FLAWS_PROMPT);
    expect(req.messages[0]!.content.length).toBe("Evidence card:\n\n".length + MAX_CARD_AI_CHARS);
  });

  it("rejects an empty answer from the user's own key", async () => {
    llm.reply = "   ";
    await expect(runCardAi("summary", "card", "t")).rejects.toThrow("The AI returned an empty answer.");
  });

  it("falls back to the site when no key is configured", async () => {
    llm.configured = false;
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ result: "from site" }) }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await runCardAi("flaws", "card", "t")).toBe("from site");
    expect(llm.callLlm).not.toHaveBeenCalled();
  });

  it("reports an empty or non-string site answer", async () => {
    for (const result of ["", "   ", 5, undefined]) {
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ result }) })));
      await expect(requestSiteCardAi("summary", "x", "t")).rejects.toThrow("The AI returned an empty answer.");
    }
  });

  it("falls back to a status message when the error body is unreadable or has no message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => { throw new Error("bad json"); } })));
    await expect(requestSiteCardAi("summary", "x", "t")).rejects.toThrow("AI request failed (500).");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 429, json: async () => ({ error: "" }) })));
    await expect(requestSiteCardAi("summary", "x", "t")).rejects.toThrow("AI request failed (429).");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: 4 }) })));
    await expect(requestSiteCardAi("summary", "x", "t", "/custom")).rejects.toThrow("AI request failed (400).");
  });
});
