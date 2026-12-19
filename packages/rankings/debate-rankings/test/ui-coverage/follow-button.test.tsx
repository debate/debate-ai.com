// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { click, flush, mount, type Mounted } from "../helpers/mount"

const m = vi.hoisted(() => ({ fetchState: vi.fn(), setFollow: vi.fn() }))
vi.mock("../../src/leaderboard/follows/profile-follows", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/follows/profile-follows")>()),
  fetchFollowState: m.fetchState,
  setProfileFollow: m.setFollow,
}))

import { FollowButton } from "../../src/leaderboard/profile/FollowButton"

const state = (over: Partial<{ following: boolean; signedIn: boolean }> = {}) => ({
  kind: "team" as const,
  slug: "harker-ll",
  followers: 3,
  following: false,
  signedIn: true,
  ...over,
})

let view: Mounted | null = null
beforeEach(() => {
  m.fetchState.mockReset()
  m.setFollow.mockReset()
})
afterEach(async () => {
  await view?.unmount()
  view = null
})

const button = () => view!.container.querySelector("button") as HTMLButtonElement

describe("FollowButton", () => {
  it("stays disabled until the follow state loads, and does not fetch without a slug", async () => {
    m.fetchState.mockReturnValue(new Promise(() => {}))
    view = await mount(<FollowButton kind="team" slug="harker-ll" name="Harker LL" />)
    expect(button().disabled).toBe(true)
    expect(button().textContent).toBe("Follow")
    await view.unmount()
    m.fetchState.mockClear()
    view = await mount(<FollowButton kind="team" slug="" name="x" />)
    expect(m.fetchState).not.toHaveBeenCalled()
  })

  it("offers sign-in to a signed-out viewer", async () => {
    m.fetchState.mockResolvedValue(state({ signedIn: false }))
    view = await mount(<FollowButton kind="team" slug="harker-ll" name="Harker LL" />)
    await flush()
    const link = view.container.querySelector("a")!
    expect(link.getAttribute("href")).toBe("/login")
    expect(link.textContent).toBe("Sign in to follow")
    expect(view.container.querySelector("button")).toBeNull()
  })

  it("follows and unfollows, showing the news feed link while following", async () => {
    m.fetchState.mockResolvedValue(state())
    m.setFollow.mockResolvedValueOnce(state({ following: true })).mockResolvedValueOnce(state({ following: false }))
    view = await mount(<FollowButton kind="team" slug="harker-ll" name="Harker LL" />)
    await flush()
    expect(button().disabled).toBe(false)
    expect(button().getAttribute("aria-pressed")).toBe("false")
    expect(view.container.querySelector('a[href="/news"]')).toBeNull()

    await click(button())
    expect(m.setFollow).toHaveBeenLastCalledWith({ kind: "team", slug: "harker-ll", name: "Harker LL" }, true)
    expect(button().textContent).toBe("Following")
    expect(button().getAttribute("aria-pressed")).toBe("true")
    expect(view.container.querySelector('a[href="/news"]')?.textContent).toBe("See updates in your news feed")

    await click(button())
    expect(m.setFollow).toHaveBeenLastCalledWith({ kind: "team", slug: "harker-ll", name: "Harker LL" }, false)
    expect(button().textContent).toBe("Follow")
    expect(view.container.querySelector('a[href="/news"]')).toBeNull()
  })

  it("shows the server's message when a change fails, then clears it on the next try", async () => {
    m.fetchState.mockResolvedValue(state())
    m.setFollow.mockRejectedValueOnce(new Error("Too many follows")).mockRejectedValueOnce("weird")
    view = await mount(<FollowButton kind="school" slug="harker" name="Harker" />)
    await flush()
    await click(button())
    expect(view.container.querySelector(".text-destructive")?.textContent).toBe("Too many follows")
    expect(button().disabled).toBe(false)
    await click(button())
    expect(view.container.querySelector(".text-destructive")?.textContent).toBe("Couldn't update your follow.")
  })

  it("leaves the button disabled when the state fails to load", async () => {
    m.fetchState.mockRejectedValue(new Error("offline"))
    view = await mount(<FollowButton kind="team" slug="harker-ll" name="Harker LL" />)
    await flush()
    expect(button().disabled).toBe(true)
    await click(button())
    expect(m.setFollow).not.toHaveBeenCalled()
  })
})
