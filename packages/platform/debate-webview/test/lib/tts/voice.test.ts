import { describe, expect, it } from "vite-plus/test"
import {
  DEFAULT_AURA_SPEAKER,
  MAX_TTS_CHARS,
  AURA_DAILY_LIMIT,
  auraSpeaker,
  kokoroVoiceOrDefault,
  wantsAura,
  cloudflareRunUrl,
  isAudioContentType,
  parseTtsRequest,
  qwksearchVoiceBody,
} from "../../../src/lib/tts/voice"

describe("parseTtsRequest", () => {
  it("defaults to Kokoro on the auto route and collapses whitespace", () => {
    expect(parseTtsRequest({ text: "  Smith  24.\n Warming " })).toEqual({
      text: "Smith 24. Warming",
      provider: "kokoro",
      voice: "",
      route: "auto",
    })
  })

  it("keeps a known provider, voice and route and caps the text", () => {
    const req = parseTtsRequest({ text: "a".repeat(MAX_TTS_CHARS + 50), provider: "deepgram", voice: "aura-luna-en", route: "cloudflare" })
    expect(req).toMatchObject({ provider: "deepgram", voice: "aura-luna-en", route: "cloudflare" })
    expect("text" in req && req.text.length).toBe(MAX_TTS_CHARS)
  })

  it("refuses empty text and non-objects", () => {
    expect(parseTtsRequest({ text: "   " })).toEqual({ error: "Nothing to read." })
    expect(parseTtsRequest(null)).toHaveProperty("error")
  })

  it("replaces an unknown provider or route with the defaults", () => {
    expect(parseTtsRequest({ text: "x", provider: "whisper", route: "elsewhere" })).toMatchObject({
      provider: "kokoro",
      route: "auto",
    })
  })
})

describe("wantsAura", () => {
  it("is false for Kokoro, the default, whatever the route", () => {
    expect(wantsAura({ provider: "kokoro", route: "auto" })).toBe(false)
    expect(wantsAura({ provider: "kokoro", route: "cloudflare" })).toBe(false)
  })

  it("is true only for an explicit Deepgram request that does not pin QwkSearch", () => {
    expect(wantsAura({ provider: "deepgram", route: "auto" })).toBe(true)
    expect(wantsAura({ provider: "deepgram", route: "cloudflare" })).toBe(true)
    expect(wantsAura({ provider: "deepgram", route: "qwksearch" })).toBe(false)
  })

  it("caps Aura at 20 calls a day", () => {
    expect(AURA_DAILY_LIMIT).toBe(20)
  })
})

describe("kokoroVoiceOrDefault", () => {
  it("keeps Kokoro voice ids and drops Aura speakers", () => {
    expect(kokoroVoiceOrDefault("af_heart")).toBe("af_heart")
    expect(kokoroVoiceOrDefault("aura-luna-en")).toBe("")
    expect(kokoroVoiceOrDefault("luna")).toBe("")
    expect(kokoroVoiceOrDefault("")).toBe("")
  })
})

describe("auraSpeaker", () => {
  it("maps Aura names and Deepgram model ids, else the default", () => {
    expect(auraSpeaker("orion")).toBe("orion")
    expect(auraSpeaker("aura-luna-en")).toBe("luna")
    expect(auraSpeaker("af_heart")).toBe(DEFAULT_AURA_SPEAKER)
    expect(auraSpeaker("")).toBe(DEFAULT_AURA_SPEAKER)
  })
})

describe("request helpers", () => {
  it("builds QwkSearch's body: always Kokoro, no empty or non-Kokoro voice", () => {
    expect(JSON.parse(qwksearchVoiceBody({ text: "hi", provider: "kokoro", voice: "", route: "auto" }))).toEqual({
      text: "hi",
      provider: "kokoro",
    })
    expect(JSON.parse(qwksearchVoiceBody({ text: "hi", provider: "deepgram", voice: "aura-luna-en", route: "auto" }))).toEqual({
      text: "hi",
      provider: "kokoro",
    })
    expect(JSON.parse(qwksearchVoiceBody({ text: "hi", provider: "kokoro", voice: "bf_emma", route: "auto" }))).toEqual({
      text: "hi",
      provider: "kokoro",
      voice: "bf_emma",
    })
  })

  it("builds the Cloudflare REST URL", () => {
    expect(cloudflareRunUrl("acc123")).toBe("https://api.cloudflare.com/client/v4/accounts/acc123/ai/run/@cf/deepgram/aura-1")
  })

  it("recognises audio content types only", () => {
    expect(isAudioContentType("audio/wav")).toBe(true)
    expect(isAudioContentType("audio/mpeg; charset=binary")).toBe(true)
    expect(isAudioContentType("application/json")).toBe(false)
    expect(isAudioContentType(null)).toBe(false)
  })
})
