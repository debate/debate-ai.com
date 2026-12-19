import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { getMediaDevices, getUserMedia } from "../src/recorder/media-devices"

afterEach(() => vi.unstubAllGlobals())

describe("getMediaDevices", () => {
  it("returns undefined when navigator does not exist", () => {
    vi.stubGlobal("navigator", undefined)
    expect(getMediaDevices()).toBeUndefined()
  })

  it("returns undefined when mediaDevices is missing or null (insecure context, old WebView)", () => {
    vi.stubGlobal("navigator", {})
    expect(getMediaDevices()).toBeUndefined()
    vi.stubGlobal("navigator", { mediaDevices: null })
    expect(getMediaDevices()).toBeUndefined()
  })

  it("returns the mediaDevices object when present", () => {
    const md = { getUserMedia: vi.fn() }
    vi.stubGlobal("navigator", { mediaDevices: md })
    expect(getMediaDevices()).toBe(md)
  })
})

describe("getUserMedia", () => {
  it("rejects (never throws synchronously) when the API is unavailable", async () => {
    vi.stubGlobal("navigator", {})
    let promise: Promise<MediaStream> | undefined
    expect(() => {
      promise = getUserMedia({ audio: true })
    }).not.toThrow()
    await expect(promise).rejects.toThrow(/Microphone access is unavailable/)
  })

  it("rejects when mediaDevices exists but has no getUserMedia", async () => {
    vi.stubGlobal("navigator", { mediaDevices: {} })
    await expect(getUserMedia({ audio: true })).rejects.toThrow(/HTTPS/)
  })

  it("forwards the constraints and resolves with the stream", async () => {
    const stream = { id: "s" } as unknown as MediaStream
    const gum = vi.fn().mockResolvedValue(stream)
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: gum } })
    await expect(getUserMedia({ audio: { echoCancellation: true } })).resolves.toBe(stream)
    expect(gum).toHaveBeenCalledWith({ audio: { echoCancellation: true } })
  })

  it("propagates a permission denial from the browser", async () => {
    const err = new DOMException("denied", "NotAllowedError")
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(err) } })
    await expect(getUserMedia({ audio: true })).rejects.toBe(err)
  })
})
