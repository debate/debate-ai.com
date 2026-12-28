// @vitest-environment jsdom
/**
 * @fileoverview The alert panels show when an account delete failed.
 */

import { createElement } from "react"
import { afterEach, expect, it, vi } from "vite-plus/test"
import { AccountDeleteFailuresNotice } from "../../src/account-sync/AccountDeleteFailuresNotice"
import { createFailedAccountDeletes } from "../../src/account-sync/failed-account-deletes"
import { click, flush, mount, type Mounted } from "../helpers/mount"

let view: Mounted | null = null
afterEach(async () => {
  await view?.unmount()
  view = null
})

it("appears with the number that failed, and offers a retry and a dismiss", async () => {
  const failed = createFailedAccountDeletes()
  const retry = vi.fn()
  const dismiss = vi.fn(() => void failed.clear())
  const failures = { count: failed.count, subscribe: failed.subscribe, retry, dismiss }
  view = await mount(createElement(AccountDeleteFailuresNotice, { failures, singular: "pairing", plural: "pairings" }))
  const { container } = view
  expect(container.innerHTML).toBe("")

  await flush(() => failed.add("a"))
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "1 pairing couldn't be removed from your account.",
  )
  await flush(() => failed.add("b"))
  expect(container.textContent).toContain("2 pairings couldn't be removed from your account.")

  const [retryButton, dismissButton] = [...container.querySelectorAll("button")]
  expect([retryButton!.textContent, dismissButton!.textContent]).toEqual(["Try again", "Dismiss"])
  await click(retryButton!)
  expect(retry).toHaveBeenCalledTimes(1)
  await click(dismissButton!)
  expect(container.innerHTML).toBe("")
})
