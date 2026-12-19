import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  getAmplitudeTrackClient,
  setAmplitudeTrackClient,
  trackAmplitudeEvent,
} from "../../../../src/lib/analytics/amplitude/track"

describe("trackAmplitudeEvent", () => {
  afterEach(() => {
    setAmplitudeTrackClient(null)
  })

  it("is a no-op until a client is registered", () => {
    expect(getAmplitudeTrackClient()).toBeNull()
    expect(() => trackAmplitudeEvent("Download Clicked", { download_target: "windows" })).not.toThrow()
  })

  it("forwards events to the registered client", () => {
    const track = vi.fn()
    setAmplitudeTrackClient({ track })
    trackAmplitudeEvent("Download Clicked", { download_target: "ios", is_unique_ip: true })
    expect(track).toHaveBeenCalledWith("Download Clicked", {
      download_target: "ios",
      is_unique_ip: true,
    })
  })

  it("swallows track errors so click handlers stay safe", () => {
    setAmplitudeTrackClient({
      track: () => {
        throw new Error("sdk down")
      },
    })
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(() => trackAmplitudeEvent("Download Clicked")).not.toThrow()
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})
