/**
 * @fileoverview The watch page's AI client: what each request sends to the
 * shared `/api/reason-ai` proxy, how error replies become retryable or final
 * `SpeechAiError`s, how retries back off and stop on abort, and what each
 * request does with a reply it cannot use.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SpeechAiError,
  detectRoundSpeeches,
  isRetryableAiError,
  requestFlowChart,
  requestLectureSummary,
  requestPageFlowChart,
  requestSpeechSegmentation,
  requestSpeechSummary,
  withAiRetries,
} from "../src/lib/speech-ai-client";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn();
const sent = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body as string);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const chartJson = JSON.stringify({
  summary: "Came down to the DA.",
  nodes: [{ id: "a1", side: "aff", label: "Advantage", text: "Jobs.", speech: "1AC" }],
});
const flowInput = { speeches: [{ label: "1AC", heading: "1AC", side: "aff" as const, outline: "- **Adv**" }] };

describe("isRetryableAiError", () => {
  it("follows the flag on a SpeechAiError", () => {
    expect(isRetryableAiError(new SpeechAiError("busy", { status: 503, retryable: true }))).toBe(true);
    expect(isRetryableAiError(new SpeechAiError("no", { status: 401, retryable: false }))).toBe(false);
  });

  it("retries a dropped network (a TypeError from fetch) but not other errors", () => {
    expect(isRetryableAiError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isRetryableAiError(new Error("boom"))).toBe(false);
    expect(isRetryableAiError("string")).toBe(false);
  });

  it("keeps the status and name on the error", () => {
    const error = new SpeechAiError("x", { status: 429, retryable: true });
    expect(error).toMatchObject({ name: "SpeechAiError", status: 429, message: "x" });
    expect(error).toBeInstanceOf(Error);
  });
});

describe("withAiRetries", () => {
  const busy = () => new SpeechAiError("busy", { status: 503, retryable: true });

  it("returns the first success without waiting", async () => {
    await expect(withAiRetries(async () => 7)).resolves.toBe(7);
  });

  it("waits the configured delay between tries, reusing the last delay when it runs out", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const task = vi.fn(async () => {
      calls++;
      if (calls < 4) throw busy();
      return "done";
    });
    const pending = withAiRetries(task, { attempts: 4, delays: [100, 300] });
    await vi.advanceTimersByTimeAsync(99);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(299);
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(300);
    await expect(pending).resolves.toBe("done");
  });

  it("gives up with the last error once the attempts are used", async () => {
    const task = vi.fn(async () => {
      throw busy();
    });
    await expect(withAiRetries(task, { attempts: 2, delays: [0] })).rejects.toThrow("busy");
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("does not retry a final error", async () => {
    const task = vi.fn(async () => {
      throw new Error("bad");
    });
    await expect(withAiRetries(task, { delays: [0] })).rejects.toThrow("bad");
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("stops at once when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const task = vi.fn(async () => {
      throw busy();
    });
    await expect(withAiRetries(task, { signal: controller.signal, delays: [0] })).rejects.toThrow("busy");
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("rejects with the abort reason when aborted during the wait", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const task = vi.fn(async () => {
      throw busy();
    });
    const pending = withAiRetries(task, { signal: controller.signal, delays: [5000] });
    const caught = pending.catch((error) => error);
    await vi.advanceTimersByTimeAsync(10);
    controller.abort(new Error("user left"));
    expect((await caught).message).toBe("user left");
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("falls back to an AbortError when the signal carries no reason", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const task = vi.fn(async () => {
      throw busy();
    });
    const caught = withAiRetries(task, { signal: controller.signal, delays: [5000], attempts: 3 }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    expect(await caught).toMatchObject({ name: "AbortError" });
  });
});

describe("the proxy request", () => {
  it("posts the system prompt, the prompt as a user message and the free flag", async () => {
    fetchMock.mockResolvedValue(reply({ text: "- **Case**" }));
    await requestSpeechSummary({ heading: "1NR", side: "neg", transcript: "words words" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/reason-ai");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    expect(sent()).toMatchObject({ maxTokens: 1800, temperature: 0.3, free: true });
    expect(sent().messages).toEqual([{ role: "user", content: expect.stringContaining("words words") }]);
    expect(sent().system).toEqual(expect.any(String));
  });

  it("uses the endpoint and signal it is given", async () => {
    fetchMock.mockResolvedValue(reply({ text: "- point" }));
    const controller = new AbortController();
    await requestLectureSummary({ transcript: "lecture words" }, { endpoint: "/custom", signal: controller.signal });
    expect(fetchMock.mock.calls[0][0]).toBe("/custom");
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it("surfaces the proxy's own message, final for a sign-in error", async () => {
    fetchMock.mockResolvedValue(reply({ error: "Sign in to use AI features." }, 401));
    const error = await requestLectureSummary({ transcript: "t" }).catch((e) => e);
    expect(error).toBeInstanceOf(SpeechAiError);
    expect(error).toMatchObject({ message: "Sign in to use AI features.", status: 401, retryable: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("names the status when the error reply is not JSON, and retries it when it is a server error", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async () => new Response("<html>bad gateway</html>", { status: 502 }));
    const caught = requestFlowChart(flowInput).catch((e) => e);
    await vi.runAllTimersAsync();
    const error = await caught;
    expect(error).toMatchObject({ message: "The AI request failed (502).", status: 502, retryable: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("treats a reply with no text as empty", async () => {
    fetchMock.mockResolvedValue(reply({}));
    await expect(requestSpeechSegmentation({ captions: [{ text: "hello", start: 0, duration: 2 }] })).rejects.toThrow(
      "The AI couldn't find any speeches",
    );
  });
});

describe("requestLectureSummary", () => {
  it("returns the outline and asks for the larger token budget", async () => {
    fetchMock.mockResolvedValue(reply({ text: "- **Thesis**: it matters\n- **Warrant**: because" }));
    const outline = await requestLectureSummary({ transcript: "a long lecture", videoTitle: "Kritik 101" });
    expect(outline).toContain("**Thesis**");
    expect(sent()).toMatchObject({ maxTokens: 2400, temperature: 0.3 });
    expect(sent().messages[0].content).toContain("Kritik 101");
  });

  it("asks again when the reply is not an outline, up to the attempts it was given", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async () => reply({ text: "Sorry, I cannot help." }));
    const caught = requestLectureSummary({ transcript: "t" }, { attempts: 2 }).catch((e) => e);
    await vi.runAllTimersAsync();
    expect(await caught).toMatchObject({ message: "The AI's reply couldn't be read as an outline. Try again.", retryable: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe.each([
  ["requestFlowChart", (options?: object) => requestFlowChart(flowInput, options), 6000],
  [
    "requestPageFlowChart",
    (options?: object) => requestPageFlowChart({ title: "Page", sections: [{ label: "§1", heading: "Intro", text: "Words." }] }, options),
    6000,
  ],
])("%s", (_name, request, maxTokens) => {
  it("parses the mind map out of the reply", async () => {
    fetchMock.mockResolvedValue(reply({ text: chartJson }));
    const chart = await request();
    expect(chart.nodes).toHaveLength(1);
    expect(chart.nodes[0]).toMatchObject({ id: "a1", side: "aff", label: "Advantage", speech: "1AC" });
    expect(sent()).toMatchObject({ maxTokens, temperature: 0.2 });
  });

  it("retries a reply with no usable bubble, then reports it as unreadable", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async () => reply({ text: "I made no chart" }));
    const caught = request().catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    expect(await caught).toMatchObject({ message: "The AI's reply couldn't be read as a flow chart. Try again.", retryable: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("succeeds on a retry after a rate limit", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(reply({ error: "slow down" }, 429)).mockResolvedValueOnce(reply({ text: chartJson }));
    const pending = request();
    await vi.runAllTimersAsync();
    expect((await pending).nodes).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("detectRoundSpeeches", () => {
  const cues = (minutes: number) => {
    const out = [];
    for (let t = 0; t < minutes * 60; t += 4) out.push({ text: "and the next argument is", start: t, duration: 4 });
    return out;
  };

  it("uses the model's placement when it answers", async () => {
    fetchMock.mockResolvedValue(
      reply({ text: JSON.stringify({ format: "ld", speeches: [{ name: "AC", start: "0:10", end: "6:00", confidence: 0.9 }] }) }),
    );
    const result = await detectRoundSpeeches({ captions: cues(10) }, 3);
    expect(result.source).toBe("ai");
    expect(result.segmentation.speeches[0]).toMatchObject({ name: "AC", startSeconds: 10, endSeconds: 360 });
    expect(result.aiError).toBeUndefined();
  });

  it("rethrows when the model fails and the captions are too sparse for a pause guess", async () => {
    fetchMock.mockResolvedValue(reply({ error: "Sign in to use AI features." }, 401));
    await expect(detectRoundSpeeches({ captions: [{ text: "hi", start: 0, duration: 2 }] }, 3)).rejects.toThrow(
      "Sign in to use AI features.",
    );
  });

  it("does not fall back to the pauses when the caller aborted", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementation(async () => {
      controller.abort();
      throw new DOMException("Aborted", "AbortError");
    });
    await expect(detectRoundSpeeches({ captions: cues(40) }, 3, { signal: controller.signal })).rejects.toThrow("Aborted");
  });
});
