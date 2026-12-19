// @vitest-environment jsdom
/**
 * @fileoverview Pins that the docs read-aloud button asks the site for Kokoro
 * by default and only asks for Deepgram Aura when a part's Settings voice is a
 * Cloudflare one (`voice-read-button.tsx`).
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  DEFAULT_VOICE_OPTIONS,
  anyPartUsesCloudflare,
  kokoroPartVoice,
  partUsesCloudflare,
  siteSpeechFor,
} from "../../../../packages/platform/debate-help-docs/components/guides/voice-read-button"

type Voice = Parameters<typeof siteSpeechFor>[0]

function voiceModule(stored: Record<string, string>): Voice {
  const engineOf = (id: string) => (id.startsWith("aura-") ? "cloudflare" : id.startsWith("browser") ? "browser" : "kokoro")
  return {
    DEFAULT_READ_VOICE_ID: "af_heart",
    readStoredVoiceId: (part?: string) => stored[part ?? "tag"] ?? "af_heart",
    readVoiceEngine: engineOf,
    readVoiceChoice: (id: string) => (id === "browser" ? "browser" : { provider: engineOf(id), voice: id }),
  } as unknown as Voice
}

afterEach(() => vi.unstubAllGlobals())

describe("docs read-aloud voice", () => {
  it("uses the site's Kokoro by default (Local Kokoro off)", () => {
    expect(DEFAULT_VOICE_OPTIONS.localKokoro).toBe(false)
  })

  it("treats only an aura voice as Cloudflare", () => {
    expect(anyPartUsesCloudflare(voiceModule({}))).toBe(false)
    const aura = voiceModule({ author: "aura-luna-en" })
    expect(anyPartUsesCloudflare(aura)).toBe(true)
    expect(partUsesCloudflare(aura, "author")).toBe(true)
    expect(partUsesCloudflare(aura, "tag")).toBe(false)
  })

  it("falls back to the default Kokoro voice when a part has a non-Kokoro voice", () => {
    expect(kokoroPartVoice(voiceModule({ tag: "af_bella" }), "tag")).toBe("af_bella")
    expect(kokoroPartVoice(voiceModule({ tag: "aura-luna-en" }), "tag")).toBe("af_heart")
  })

  it("asks the site for Kokoro by default and Aura only for an aura voice", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } }))
    vi.stubGlobal("fetch", fetchMock)
    const signal = new AbortController().signal
    const bodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init?.body as string))

    await siteSpeechFor(voiceModule({}), "tag")("hello", signal)
    await siteSpeechFor(voiceModule({ tag: "aura-luna-en" }), "tag")("hello", signal)

    expect(bodies()[0]).toMatchObject({ text: "hello", provider: "kokoro" })
    expect(bodies()[1]).toMatchObject({ text: "hello", provider: "deepgram", voice: "aura-luna-en" })
  })
})
