import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  VIDEO_HOURS_WATCHED_EVENT,
  VIDEO_WATCHED_EVENT,
  VIDEO_WATCHED_FIVE_MINUTES_EVENT,
  VIDEO_WATCH_FIVE_MINUTES_SECONDS,
  reportVideoWatchProgress,
  resetVideoWatchAnalyticsState,
  type AmplitudeVideoWatchClient,
} from "../../../../src/lib/analytics/amplitude/video-watch"

function fakeClient() {
  const client = {
    track: vi.fn((_eventInput: string, _eventProperties?: Record<string, unknown>) => undefined),
    getUserId: vi.fn(() => undefined as string | undefined),
    getDeviceId: vi.fn(() => "device-abc" as string | undefined),
    getSessionId: vi.fn(() => 42 as number | undefined),
  } satisfies AmplitudeVideoWatchClient
  return client
}

const baseDetail = {
  videoId: "vid-1",
  positionSeconds: 30,
  previousPositionSeconds: 0,
  durationSeconds: 3600,
  title: "NDT Final",
}

describe("reportVideoWatchProgress", () => {
  beforeEach(() => {
    resetVideoWatchAnalyticsState()
  })

  it("tracks Video Watched for guests and signed-in users", () => {
    const guest = fakeClient()
    expect(
      reportVideoWatchProgress(guest, baseDetail, { isGuest: true, viewerKey: "guest-a" }).watched,
    ).toBe(true)
    expect(guest.track).toHaveBeenCalledWith(
      VIDEO_WATCHED_EVENT,
      expect.objectContaining({ video_id: "vid-1", is_guest: true }),
    )

    resetVideoWatchAnalyticsState()
    const signedIn = fakeClient()
    signedIn.getUserId = vi.fn(() => "user-1")
    expect(
      reportVideoWatchProgress(signedIn, baseDetail, {
        isGuest: false,
        viewerKey: "user:user-1",
      }).watched,
    ).toBe(true)
    expect(signedIn.track).toHaveBeenCalledWith(
      VIDEO_WATCHED_EVENT,
      expect.objectContaining({ video_id: "vid-1", is_guest: false }),
    )
  })

  it("dedupes Video Watched for the same viewer+session+video", () => {
    const client = fakeClient()
    const first = reportVideoWatchProgress(client, baseDetail, {
      isGuest: true,
      viewerKey: "guest-a",
    })
    const second = reportVideoWatchProgress(client, { ...baseDetail, positionSeconds: 60, previousPositionSeconds: 30 }, {
      isGuest: true,
      viewerKey: "guest-a",
    })
    expect(first.watched).toBe(true)
    expect(second.watched).toBe(false)
    expect(client.track.mock.calls.filter(([name]) => name === VIDEO_WATCHED_EVENT)).toHaveLength(1)
  })

  it("fires Video Watched 5+ Minutes once when position crosses five minutes", () => {
    const client = fakeClient()
    const before = reportVideoWatchProgress(
      client,
      { ...baseDetail, positionSeconds: VIDEO_WATCH_FIVE_MINUTES_SECONDS - 1, previousPositionSeconds: 0 },
      { isGuest: false, viewerKey: "user:u1" },
    )
    expect(before.fiveMinutes).toBe(false)

    const crossed = reportVideoWatchProgress(
      client,
      {
        ...baseDetail,
        positionSeconds: VIDEO_WATCH_FIVE_MINUTES_SECONDS,
        previousPositionSeconds: VIDEO_WATCH_FIVE_MINUTES_SECONDS - 1,
      },
      { isGuest: false, viewerKey: "user:u1" },
    )
    expect(crossed.fiveMinutes).toBe(true)
    expect(client.track).toHaveBeenCalledWith(
      VIDEO_WATCHED_FIVE_MINUTES_EVENT,
      expect.objectContaining({ video_id: "vid-1", position_seconds: VIDEO_WATCH_FIVE_MINUTES_SECONDS }),
    )

    const again = reportVideoWatchProgress(
      client,
      {
        ...baseDetail,
        positionSeconds: VIDEO_WATCH_FIVE_MINUTES_SECONDS + 30,
        previousPositionSeconds: VIDEO_WATCH_FIVE_MINUTES_SECONDS,
      },
      { isGuest: false, viewerKey: "user:u1" },
    )
    expect(again.fiveMinutes).toBe(false)
    expect(
      client.track.mock.calls.filter(([name]) => name === VIDEO_WATCHED_FIVE_MINUTES_EVENT),
    ).toHaveLength(1)
  })

  it("tracks guest hours into guest and all buckets", () => {
    const client = fakeClient()
    const result = reportVideoWatchProgress(
      client,
      { ...baseDetail, positionSeconds: 20, previousPositionSeconds: 0 },
      { isGuest: true, viewerKey: "guest-a" },
    )
    expect(result.watchedSeconds).toBe(20)
    expect(result.hoursEvents).toBe(2)
    const hourCalls = client.track.mock.calls.filter(([name]) => name === VIDEO_HOURS_WATCHED_EVENT)
    expect(hourCalls).toHaveLength(2)
    expect(hourCalls.map(([, props]) => (props as { audience_bucket: string }).audience_bucket).sort()).toEqual([
      "all",
      "guest",
    ])
    expect(hourCalls[0][1]).toEqual(
      expect.objectContaining({ hours: 20 / 3600, seconds: 20, is_guest: true }),
    )
  })

  it("tracks signed-in hours only into the all bucket", () => {
    const client = fakeClient()
    const result = reportVideoWatchProgress(
      client,
      { ...baseDetail, positionSeconds: 15, previousPositionSeconds: 0 },
      { isGuest: false, viewerKey: "user:u1" },
    )
    expect(result.hoursEvents).toBe(1)
    const hourCalls = client.track.mock.calls.filter(([name]) => name === VIDEO_HOURS_WATCHED_EVENT)
    expect(hourCalls).toHaveLength(1)
    expect(hourCalls[0][1]).toEqual(
      expect.objectContaining({ audience_bucket: "all", is_guest: false, seconds: 15 }),
    )
  })

  it("ignores seek jumps when attributing hours", () => {
    const client = fakeClient()
    reportVideoWatchProgress(
      client,
      { ...baseDetail, positionSeconds: 10, previousPositionSeconds: 0 },
      { isGuest: false, viewerKey: "user:u1" },
    )
    const afterSeek = reportVideoWatchProgress(
      client,
      { ...baseDetail, positionSeconds: 600, previousPositionSeconds: 10 },
      { isGuest: false, viewerKey: "user:u1" },
    )
    expect(afterSeek.watchedSeconds).toBe(0)
    // First call had hours; seek did not add more hour events beyond the first batch.
    const hourCalls = client.track.mock.calls.filter(([name]) => name === VIDEO_HOURS_WATCHED_EVENT)
    expect(hourCalls).toHaveLength(1)
  })

  it("ignores empty video ids", () => {
    const client = fakeClient()
    expect(
      reportVideoWatchProgress(client, { ...baseDetail, videoId: "  " }, { isGuest: true }),
    ).toEqual({ watched: false, fiveMinutes: false, hoursEvents: 0, watchedSeconds: 0 })
    expect(client.track).not.toHaveBeenCalled()
  })
})
