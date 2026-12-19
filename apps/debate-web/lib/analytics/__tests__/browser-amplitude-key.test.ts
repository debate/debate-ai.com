import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const env: Record<string, string | undefined> = {}

vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }))

const { resolveBrowserAmplitudeApiKey } = await import("../browser-amplitude-key")

const KEY_A = "cd6b0d8a000fdbc113d2b426e84f0a32"
const KEY_B = "ef2e05db391ca65150906f654f75f8ff"

beforeEach(() => {
  for (const key of Object.keys(env)) delete env[key]
})

afterEach(() => {
  for (const key of Object.keys(env)) delete env[key]
})

describe("resolveBrowserAmplitudeApiKey", () => {
  it("prefers NEXT_PUBLIC_AMPLITUDE_API_KEY over AMPLITUDE_API_KEY", () => {
    env.NEXT_PUBLIC_AMPLITUDE_API_KEY = KEY_A
    env.AMPLITUDE_API_KEY = KEY_B
    expect(resolveBrowserAmplitudeApiKey()).toBe(KEY_A)
  })

  it("falls back to AMPLITUDE_API_KEY when NEXT_PUBLIC is missing", () => {
    env.AMPLITUDE_API_KEY = KEY_B
    expect(resolveBrowserAmplitudeApiKey()).toBe(KEY_B)
  })

  it("rejects malformed keys and ignores the secret", () => {
    env.NEXT_PUBLIC_AMPLITUDE_API_KEY = "not-a-key"
    env.AMPLITUDE_API_KEY = "also-bad"
    env.AMPLITUDE_SECRET = "b228634f40f4ecd104958b037dfefdb9"
    expect(resolveBrowserAmplitudeApiKey()).toBeNull()
  })

  it("returns null when nothing is set", () => {
    expect(resolveBrowserAmplitudeApiKey()).toBeNull()
  })
})
