// @vitest-environment jsdom
/**
 * @fileoverview Response AI button opens a modal with settings + editable
 * prompt; submitting looks up caselist evidence then posts to `/api/reason-ai`
 * and renders top responses/offcases per argument.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { SpeechFallacyHintsButton } from "../src/layout/SpeechFallacyHintsButton"
import { DEFAULT_RESPONSE_AI_PROMPT } from "../src/round/response-ai"
import { RESPONSE_AI_PREFERENCES_STORAGE_KEY, saveResponseAiPrompt } from "../src/state/responseAiPreferences"
import { cleanup, click, flush, mount, typeInto } from "./dom-helpers"

const VALID_REPLY = JSON.stringify({
  summary: "Lead Politics; answer solvency second.",
  arguments: [
    {
      argument: "Space advantage",
      excerpt: "asteroid mining",
      responses: [
        {
          title: "No solvency",
          rationale: "Mining timelines are speculative.",
          source: "coach",
        },
      ],
      offcases: [
        {
          title: "Politics DA",
          rationale: "Common vs space affs this season.",
          source: "Emory GY",
        },
      ],
    },
  ],
})

type FetchReply = { ok: boolean; status: number; json: () => Promise<Record<string, unknown>> }

const fetchMock = vi.fn(async (url: string): Promise<FetchReply> => {
  if (String(url).includes("/api/response-ai/caselist")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        seasonYear: 2026,
        similarAffs: [{ kind: "similar-aff", title: "1AC - Space Col", score: 3, count: 2 }],
        offcases: [
          {
            kind: "offcase",
            title: "Politics DA",
            score: 4,
            count: 3,
            similarAff: "1AC - Space Col",
          },
        ],
        cards: [],
      }),
    }
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({ text: VALID_REPLY }),
  }
})

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  fetchMock.mockClear()
})

const promptBox = () =>
  document.querySelector('[data-testid="speech-fallacy-prompt"]') as HTMLTextAreaElement
const saved = () => JSON.parse(localStorage.getItem(RESPONSE_AI_PREFERENCES_STORAGE_KEY) ?? "[]")

async function openModal() {
  await mount(<SpeechFallacyHintsButton speechName="AC" speechText="Clean colonization text." />)
  await click(document.querySelector('[data-testid="speech-fallacy-button"]'))
  await flush(4)
}

/** What the account merge does after writing the store. */
async function mergeArrives(records: unknown[]) {
  const newValue = JSON.stringify(records)
  localStorage.setItem(RESPONSE_AI_PREFERENCES_STORAGE_KEY, newValue)
  window.dispatchEvent(new StorageEvent("storage", { key: RESPONSE_AI_PREFERENCES_STORAGE_KEY, newValue }))
  await flush(4)
}

async function closeModal() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
  await flush(4)
  expect(document.querySelector('[data-testid="speech-fallacy-dialog"]')).toBeNull()
}

describe("SpeechFallacyHintsButton (Response AI)", () => {
  it("saves an edited prompt on close and a setting at once", async () => {
    await openModal()
    await click(document.querySelector('[data-testid="response-ai-include-cards"]'))
    expect(saved()).toMatchObject([{ id: "settings", includeCards: false }])
    await typeInto(promptBox(), "Prefer Politics.")
    await closeModal()
    expect(saved()).toMatchObject([{ id: "settings" }, { id: "prompt", text: "Prefer Politics." }])
  })

  it("shows the account's prompt when it arrives, and doesn't undo it on close", async () => {
    await openModal()
    const fromAccount = [{ id: "prompt", text: "From my laptop", updatedAt: 5 }]
    await mergeArrives(fromAccount)
    expect(promptBox().value).toBe("From my laptop")
    await closeModal()
    expect(saved()).toEqual(fromAccount)
  })

  it("doesn't replace a prompt being typed, but still takes the account's settings", async () => {
    await openModal()
    await typeInto(promptBox(), "Half a thought")
    await mergeArrives([
      { id: "prompt", text: "From my laptop", updatedAt: 5 },
      { id: "settings", topN: 7, updatedAt: 5 },
    ])
    expect(promptBox().value).toBe("Half a thought")
    expect((document.querySelector('[data-testid="response-ai-top-n"]') as HTMLSelectElement).value).toBe("7")
  })

  it("removes the saved copy on reset", async () => {
    saveResponseAiPrompt("Mine")
    await openModal()
    expect(promptBox().value).toBe("Mine")
    await click([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Reset prompt")) ?? null)
    expect(promptBox().value).toBe(DEFAULT_RESPONSE_AI_PROMPT)
    expect(saved()).toEqual([])
  })

  it("always renders a Response AI button, even for a clean speech", async () => {
    await mount(<SpeechFallacyHintsButton speechName="1AC" speechText="The study found a 12% drop." />)
    expect(document.querySelector('[data-testid="speech-fallacy-button"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="speech-fallacy-dialog"]')).toBeNull()
  })

  it("opens a modal with settings beside an editable prompt", async () => {
    await mount(
      <SpeechFallacyHintsButton
        speechName="AC"
        speechText="Either we ban it entirely or the economy collapses."
      />,
    )
    await click(document.querySelector('[data-testid="speech-fallacy-button"]'))
    await flush(4)

    expect(document.querySelector('[data-testid="speech-fallacy-dialog"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="response-ai-settings-panel"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="response-ai-use-caselist"]')).not.toBeNull()
    const prompt = document.querySelector(
      '[data-testid="speech-fallacy-prompt"]',
    ) as HTMLTextAreaElement
    expect(prompt.value).toContain("OFFCASE")
    expect(document.querySelector('[data-testid="speech-fallacy-suggestions"]')?.textContent).toContain(
      "False dichotomy",
    )
  })

  it("submits settings + prompt and shows responses/offcases per argument", async () => {
    await mount(
      <SpeechFallacyHintsButton
        speechName="1AC"
        speechText="Asteroid mining colonization will grow the economy."
      />,
    )
    await click(document.querySelector('[data-testid="speech-fallacy-button"]'))
    await flush(4)

    const prompt = document.querySelector(
      '[data-testid="speech-fallacy-prompt"]',
    ) as HTMLTextAreaElement
    await typeInto(prompt, `${DEFAULT_RESPONSE_AI_PROMPT}\n\nPrefer Politics.`)
    await click(document.querySelector('[data-testid="speech-fallacy-submit"]'))
    await flush(12)

    expect(
      fetchMock.mock.calls.some((call) => String(call[0]).includes("/api/response-ai/caselist")),
    ).toBe(true)
    const reasonCall = fetchMock.mock.calls.find((call) => call[0] === "/api/reason-ai") as
      | [string, RequestInit]
      | undefined
    expect(reasonCall).toBeTruthy()
    const body = JSON.parse(reasonCall![1].body as string)
    expect(body.system).toContain("Prefer Politics.")
    expect(body.messages[0].content).toContain("1AC")
    expect(body.messages[0].content).toContain("Politics DA")

    const result = document.querySelector('[data-testid="speech-fallacy-result"]')
    expect(result?.textContent).toContain("Top responses")
    expect(result?.textContent).toContain("Top offcases")
    expect(result?.textContent).toContain("Politics DA")
    expect(document.querySelector('[data-testid="response-ai-caselist-evidence"]')?.textContent).toContain(
      "1AC - Space Col",
    )
  })

  it("shows the server error when analysis fails", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("/api/response-ai/caselist")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ seasonYear: 2026, similarAffs: [], offcases: [], cards: [] }),
        }
      }
      return {
        ok: false,
        status: 401,
        json: async () => ({ error: "Sign in to use AI features." }),
      }
    })
    await mount(<SpeechFallacyHintsButton speechName="AC" speechText="Clean colonization text." />)
    await click(document.querySelector('[aria-label="AC Response AI"]'))
    await flush(4)
    await click(document.querySelector('[data-testid="speech-fallacy-submit"]'))
    await flush(12)

    expect(document.querySelector('[data-testid="speech-fallacy-error"]')?.textContent).toContain(
      "Sign in to use AI features.",
    )
  })
})
