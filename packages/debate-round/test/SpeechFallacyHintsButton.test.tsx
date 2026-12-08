// @vitest-environment jsdom
/**
 * @fileoverview Speech fallacy button opens a modal with an editable prompt;
 * submitting posts to `/api/reason-ai` and renders warrant analysis per flaw.
 * Offline phrasing flags appear only after the modal is open — never as a
 * tooltip or auto-inline verdict.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SpeechFallacyHintsButton } from "../src/layout/SpeechFallacyHintsButton"
import { DEFAULT_SPEECH_FALLACY_PROMPT } from "../src/round/speech-fallacy-ai"
import { cleanup, click, flush, mount, typeInto } from "./dom-helpers"

const VALID_REPLY = JSON.stringify({
  summary: "One phrasing concern worth checking.",
  flaws: [
    {
      kind: "False dichotomy",
      excerpt: "Either we ban it entirely or the economy collapses",
      suggestion: "Name a middle option before claiming only two paths.",
      warrantAnalysis:
        "The speech asserts two outcomes without warrants that exclude alternatives.",
    },
  ],
})

type FetchReply = { ok: boolean; status: number; json: () => Promise<Record<string, unknown>> }

const fetchMock = vi.fn(async (): Promise<FetchReply> => ({
  ok: true,
  status: 200,
  json: async () => ({ text: VALID_REPLY }),
}))

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  fetchMock.mockClear()
})

describe("SpeechFallacyHintsButton", () => {
  it("always renders a fallacy button, even for a clean speech", async () => {
    await mount(<SpeechFallacyHintsButton speechName="1AC" speechText="The study found a 12% drop." />)
    expect(document.querySelector('[data-testid="speech-fallacy-button"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="speech-fallacy-dialog"]')).toBeNull()
  })

  it("opens a modal with an editable prompt and offline suggestions", async () => {
    await mount(
      <SpeechFallacyHintsButton
        speechName="AC"
        speechText="Either we ban it entirely or the economy collapses."
      />,
    )
    await click(document.querySelector('[data-testid="speech-fallacy-button"]'))
    await flush(4)

    expect(document.querySelector('[data-testid="speech-fallacy-dialog"]')).not.toBeNull()
    const prompt = document.querySelector(
      '[data-testid="speech-fallacy-prompt"]',
    ) as HTMLTextAreaElement
    expect(prompt.value).toContain("logic flaws")
    expect(document.querySelector('[data-testid="speech-fallacy-suggestions"]')?.textContent).toContain(
      "False dichotomy",
    )
  })

  it("submits the edited prompt and shows warrant analysis per flaw", async () => {
    await mount(
      <SpeechFallacyHintsButton
        speechName="1AC"
        speechText="Either we ban it entirely or the economy collapses."
      />,
    )
    await click(document.querySelector('[data-testid="speech-fallacy-button"]'))
    await flush(4)

    const prompt = document.querySelector(
      '[data-testid="speech-fallacy-prompt"]',
    ) as HTMLTextAreaElement
    await typeInto(prompt, `${DEFAULT_SPEECH_FALLACY_PROMPT}\n\nFocus on dichotomies.`)
    await click(document.querySelector('[data-testid="speech-fallacy-submit"]'))
    await flush(8)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [endpoint, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(endpoint).toBe("/api/reason-ai")
    const body = JSON.parse(init.body as string)
    expect(body.system).toContain("Focus on dichotomies.")
    expect(body.messages[0].content).toContain("1AC")
    expect(body.messages[0].content).toContain("Either we ban it")

    const result = document.querySelector('[data-testid="speech-fallacy-result"]')
    expect(result?.textContent).toContain("Warrant analysis")
    expect(result?.textContent).toContain("False dichotomy")
    expect(result?.textContent).toContain("exclude alternatives")
  })

  it("shows the server error when analysis fails", async () => {
    fetchMock.mockImplementationOnce(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: "Sign in to use AI features." }),
    }))
    await mount(<SpeechFallacyHintsButton speechName="AC" speechText="Clean text." />)
    await click(document.querySelector('[aria-label="AC fallacy analysis"]'))
    await flush(4)
    await click(document.querySelector('[data-testid="speech-fallacy-submit"]'))
    await flush(8)

    expect(document.querySelector('[data-testid="speech-fallacy-error"]')?.textContent).toContain(
      "Sign in to use AI features.",
    )
  })
})
