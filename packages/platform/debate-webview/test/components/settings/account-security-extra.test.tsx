/** @vitest-environment jsdom */
import { act } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const authMock = vi.hoisted(() => ({
  passkey: { listUserPasskeys: vi.fn(), addPasskey: vi.fn(), deletePasskey: vi.fn() },
  twoFactor: { enable: vi.fn(), verifyTotp: vi.fn(), disable: vi.fn(), generateBackupCodes: vi.fn() },
}))

vi.mock("../../../src/lib/auth/client", () => ({ authClient: authMock }))

import { PasskeysSection, TwoFactorSection } from "../../../src/components/settings/sections/AccountSecuritySection"
import { button, cleanup, click, flush, installDomShims, mount } from "../../helpers/dom"

const originalUserAgent = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent")!

function setUserAgent(value: string) {
  Object.defineProperty(navigator, "userAgent", { configurable: true, value })
}

beforeAll(installDomShims)
beforeEach(() => {
  vi.clearAllMocks()
  authMock.passkey.listUserPasskeys.mockResolvedValue({ data: [], error: null })
})
afterEach(() => {
  cleanup()
  delete (navigator as { userAgent?: string }).userAgent
  Object.defineProperty(Navigator.prototype, "userAgent", originalUserAgent)
  vi.unstubAllGlobals()
})

const nameInput = () => document.querySelector<HTMLInputElement>("input[aria-label='Passkey name']")!

describe("PasskeysSection default name", () => {
  const cases: Array<[string, string]> = [
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", "iPhone or iPad"],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8)", "Android"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "Mac"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Windows"],
    ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)", "Chromebook"],
    ["Mozilla/5.0 (X11; Linux x86_64)", "Linux"],
    ["SomeUnknownBrowser/1.0", "Passkey"],
  ]
  for (const [userAgent, expected] of cases) {
    it(`suggests "${expected}" for ${userAgent.slice(0, 30)}`, async () => {
      vi.stubGlobal("PublicKeyCredential", class {})
      setUserAgent(userAgent)
      mount(<PasskeysSection signedIn />)
      await flush()
      expect(nameInput().value).toBe(expected)
    })
  }

  it("uses the suggested name when the field is cleared before adding", async () => {
    vi.stubGlobal("PublicKeyCredential", class {})
    setUserAgent("Mozilla/5.0 (Windows NT 10.0)")
    authMock.passkey.addPasskey.mockResolvedValue({ data: {}, error: null })
    mount(<PasskeysSection signedIn />)
    await flush()
    const { change } = await import("../../helpers/dom")
    change(nameInput(), "   ")
    await act(async () => document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })))
    await flush()
    expect(authMock.passkey.addPasskey).toHaveBeenCalledWith({ name: "Windows" })
  })

  it("treats a missing passkey list as empty", async () => {
    vi.stubGlobal("PublicKeyCredential", class {})
    authMock.passkey.listUserPasskeys.mockResolvedValue({ data: null, error: null })
    mount(<PasskeysSection signedIn />)
    await flush()
    expect(document.body.textContent).toContain("No passkeys yet.")
  })
})

describe("TwoFactorSection QR code", () => {
  it("drops the QR render when the section goes away before the encoder loads", async () => {
    authMock.twoFactor.enable.mockResolvedValue({ data: { totpURI: "otpauth://totp/x?secret=ABC", backupCodes: [] }, error: null })
    const view = mount(<TwoFactorSection signedIn enabled={false} />)
    click(button("Set up an authenticator app"))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    view.unmount()
    await flush()
    expect(document.querySelector("[role=img]")).toBeNull()
  })
})
