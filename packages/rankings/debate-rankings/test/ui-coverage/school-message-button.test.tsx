// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { click, flush, mount, type Mounted } from "../helpers/mount"

const api = vi.hoisted(() => ({
  fetchFollowState: vi.fn(),
  sendSchoolMessage: vi.fn(),
}))

vi.mock("../../src/leaderboard/follows/profile-follows", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/follows/profile-follows")>()),
  fetchFollowState: api.fetchFollowState,
}))
vi.mock("../../src/schools/school-messages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/schools/school-messages")>()),
  sendSchoolMessage: api.sendSchoolMessage,
}))

const { SchoolMessageButton } = await import("../../src/leaderboard/profile/SchoolMessageButton")

let view: Mounted | null = null
beforeEach(() => {
  api.fetchFollowState.mockReset()
  api.sendSchoolMessage.mockReset()
})
afterEach(async () => {
  await view?.unmount()
  view = null
})

describe("SchoolMessageButton", () => {
  it("offers sign-in when the viewer is signed out", async () => {
    api.fetchFollowState.mockResolvedValue({
      signedIn: false,
      following: false,
      kind: "school",
      slug: "strake-jesuit",
      followers: 0,
    })
    view = await mount(<SchoolMessageButton slug="strake-jesuit" name="Strake Jesuit" />)
    await flush()
    const link = view.container.querySelector("a")!
    expect(link.getAttribute("href")).toBe("/login")
    expect(link.textContent).toContain("Sign in to message")
  })

  it("opens the compose dialog for a signed-in viewer", async () => {
    api.fetchFollowState.mockResolvedValue({
      signedIn: true,
      following: false,
      kind: "school",
      slug: "strake-jesuit",
      followers: 0,
    })
    view = await mount(<SchoolMessageButton slug="strake-jesuit" name="Strake Jesuit" />)
    await flush()
    await click(view.container.querySelector('[data-testid="school-message-button"]')!)
    const dialog = view.container.querySelector("dialog")!
    expect(dialog.hasAttribute("open") || (dialog as HTMLDialogElement).open).toBe(true)
    expect(dialog.textContent).toContain("Message Strake Jesuit")
    expect(dialog.textContent).toContain("Coaches who claim this school will see your note.")
    expect(dialog.querySelector('[data-testid="school-message-body"]')).not.toBeNull()
  })
})
