/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  refresh: vi.fn(),
  resetUser: vi.fn(),
  toastError: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }))
vi.mock("../../../src/lib/auth/client", () => ({ authClient: { signOut: mocks.signOut } }))
vi.mock("../../../src/lib/analytics/mixpanel", () => ({ resetUser: mocks.resetUser }))

import { useSignOut } from "../../../src/lib/auth/use-sign-out"
import { renderHook } from "../../helpers/render-hook"

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe("useSignOut", () => {
  it("resets analytics, signs out and refreshes the router", async () => {
    mocks.signOut.mockResolvedValue({ error: null })
    const { result } = await renderHook(() => useSignOut())
    await result.current()
    expect(mocks.resetUser).toHaveBeenCalled()
    expect(mocks.refresh).toHaveBeenCalled()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it("toasts when the server reports an error, using its message or status text", async () => {
    const { result } = await renderHook(() => useSignOut())
    mocks.signOut.mockResolvedValue({ error: { message: "bad", statusText: "Bad" } })
    await result.current()
    mocks.signOut.mockResolvedValue({ error: { message: "", statusText: "Server Error" } })
    await result.current()
    expect(mocks.toastError).toHaveBeenCalledTimes(2)
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it("toasts when the request itself throws", async () => {
    mocks.signOut.mockRejectedValue(new Error("offline"))
    const { result } = await renderHook(() => useSignOut())
    await result.current()
    expect(mocks.toastError).toHaveBeenCalledWith("Could not sign out")
  })
})
