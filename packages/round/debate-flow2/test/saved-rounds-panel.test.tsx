// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AUTO_SAVE_DELAY_MS, Flow2App } from "../src/Flow2App"
import { ACCOUNT_STATUS_POLL_MS, type SavedRoundAccountStatus } from "../src/SavedRounds"
import { ROUND_STORAGE_KEY, newRound, parseRound } from "../src/lib/round-state"
import { SAVED_ROUNDS_STORAGE_KEY, listSavedRounds, openSavedRound, saveRound } from "../src/lib/saved-rounds"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const confirm = vi.fn(() => true)

const mount = () => act(() => root.render(<Flow2App />))
const button = (name: RegExp) => {
  const found = [...host.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? ""))
  if (!found) throw new Error(`No button ${name}`)
  return found
}
const click = (name: RegExp) => act(() => button(name).click())
const proTeam = () => host.querySelector<HTMLInputElement>(".f2-teams input")!
const typeProTeam = (value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(proTeam(), value)
    proTeam().dispatchEvent(new Event("input", { bubbles: true }))
  })
const seed = (team: string, at: number) => saveRound({ ...newRound("Resolved: test", "NSDA"), proTeam: team }, at)!.round.savedId!

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, "", "/flow2")
  confirm.mockReset().mockReturnValue(true)
  vi.stubGlobal("confirm", confirm)
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe("flow2 saved rounds", () => {
  it("saves only when asked, then offers to save later edits to the same entry", () => {
    mount()
    expect(button(/^Save round$/).disabled).toBe(true)
    typeProTeam("Lincoln")
    expect(localStorage.getItem(SAVED_ROUNDS_STORAGE_KEY)).toBeNull()
    click(/^Save round$/)
    expect(button(/^Saved ✓$/).disabled).toBe(true)
    expect(host.textContent).toContain("Round saved.")
    typeProTeam("Lincoln AB")
    expect(host.textContent).not.toContain("Round saved.")
    click(/^Save changes$/)
    expect(listSavedRounds().map((r) => r.title)).toEqual(["Lincoln AB vs Con"])
  })

  describe("auto-save", () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())
    const pause = (ms = AUTO_SAVE_DELAY_MS) => act(() => void vi.advanceTimersByTime(ms))
    const titles = () => listSavedRounds().map((r) => r.title).sort()
    const openSeeded = () => {
      const id = seed("Lincoln", 100)
      localStorage.setItem(ROUND_STORAGE_KEY, JSON.stringify(openSavedRound(listSavedRounds()[0]!)))
      mount()
      return id
    }
    /** Another tab, or the account sync, saves its own version of the open round. */
    const changeElsewhere = () =>
      act(() => {
        saveRound({ ...openSavedRound(listSavedRounds()[0]!), proTeam: "Theirs" }, Date.now())
        window.dispatchEvent(new StorageEvent("storage", { key: SAVED_ROUNDS_STORAGE_KEY }))
      })

    it("saves edits to a saved round after a pause, again and again, in one entry", () => {
      openSeeded()
      typeProTeam("Lincoln A")
      pause(AUTO_SAVE_DELAY_MS - 1)
      typeProTeam("Lincoln AB")
      pause(AUTO_SAVE_DELAY_MS - 1)
      expect(titles()).toEqual(["Lincoln vs Con"])
      pause(1)
      expect(titles()).toEqual(["Lincoln AB vs Con"])
      expect(button(/^Saved ✓$/).disabled).toBe(true)
      typeProTeam("Lincoln CD")
      pause()
      expect(titles()).toEqual(["Lincoln CD vs Con"])
    })

    it("never saves a round the judge didn't", () => {
      mount()
      typeProTeam("Lincoln")
      pause(AUTO_SAVE_DELAY_MS * 5)
      expect(localStorage.getItem(SAVED_ROUNDS_STORAGE_KEY)).toBeNull()
    })

    it("keeps the round on screen linked to what it just saved, even if the page closes right then", () => {
      openSeeded()
      typeProTeam("Lincoln AB")
      pause()
      expect(parseRound(localStorage.getItem(ROUND_STORAGE_KEY))?.savedAt).toBe(listSavedRounds()[0]!.updatedAt)
    })

    it("stops and says so when the saved round changed elsewhere; Save changes keeps both", () => {
      openSeeded()
      changeElsewhere()
      typeProTeam("Mine")
      pause(AUTO_SAVE_DELAY_MS * 5)
      expect(titles()).toEqual(["Theirs vs Con"])
      expect(host.textContent).toContain("was changed in another tab or on another device")
      click(/^Save changes$/)
      expect(titles()).toEqual(["Mine vs Con", "Theirs vs Con"])
      expect(host.textContent).not.toContain("was changed in another tab")
    })

    it("notices a change elsewhere even before being told of it", () => {
      openSeeded()
      typeProTeam("Mine")
      saveRound({ ...openSavedRound(listSavedRounds()[0]!), proTeam: "Theirs" }, Date.now())
      pause()
      expect(titles()).toEqual(["Theirs vs Con"])
    })

    it("saves pending edits instead of asking when the round is replaced", () => {
      openSeeded()
      typeProTeam("Lincoln AB")
      click(/^New round$/)
      expect(confirm).not.toHaveBeenCalled()
      expect(proTeam().value).toBe("")
      expect(titles()).toEqual(["Lincoln AB vs Con"])
    })

    it("reopens the round on screen with the edits it just saved", () => {
      openSeeded()
      typeProTeam("Lincoln AB")
      click(/^Saved rounds \(1\)$/)
      click(/^Open Lincoln vs Con$/)
      expect(proTeam().value).toBe("Lincoln AB")
      expect(button(/^Saved ✓$/).disabled).toBe(true)
    })

    describe("when the judge leaves before the pause is over", () => {
      const hide = (state: DocumentVisibilityState = "hidden") => {
        vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
        document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
      }
      const onScreen = () => parseRound(localStorage.getItem(ROUND_STORAGE_KEY))
      afterEach(() => void vi.restoreAllMocks())

      it.each([
        ["hides the page", () => act(() => hide())],
        ["closes it", () => act(() => void window.dispatchEvent(new Event("pagehide")))],
        ["follows a link", () => act(() => root.render(null))],
      ])("saves the edits when the judge %s", (_how, leave) => {
        openSeeded()
        typeProTeam("Lincoln A")
        leave()
        expect(titles()).toEqual(["Lincoln A vs Con"])
        expect(onScreen()).toMatchObject({ proTeam: "Lincoln A", savedAt: listSavedRounds()[0]!.updatedAt })
      })

      it("has them saved by the time the account sync's own listeners run", () => {
        const seen: string[][] = []
        const sync = () => void seen.push(titles())
        // Attached first, as the sync's are when the page is opened from another one.
        document.addEventListener("visibilitychange", sync)
        window.addEventListener("pagehide", sync)
        openSeeded()
        typeProTeam("Lincoln A")
        act(() => hide())
        typeProTeam("Lincoln AB")
        act(() => {
          window.dispatchEvent(new Event("beforeunload"))
          window.dispatchEvent(new Event("pagehide"))
        })
        document.removeEventListener("visibilitychange", sync)
        window.removeEventListener("pagehide", sync)
        expect(seen).toEqual([["Lincoln A vs Con"], ["Lincoln AB vs Con"]])
      })

      it("stays linked to the saved copy when the page is hidden and closed in one go", () => {
        openSeeded()
        typeProTeam("Lincoln A")
        act(() => {
          hide()
          window.dispatchEvent(new Event("pagehide"))
        })
        expect(titles()).toEqual(["Lincoln A vs Con"])
        expect(onScreen()!.savedAt).toBe(listSavedRounds()[0]!.updatedAt)
      })

      it("does nothing when the page is shown again", () => {
        openSeeded()
        typeProTeam("Lincoln A")
        act(() => hide("visible"))
        expect(titles()).toEqual(["Lincoln vs Con"])
      })

      it("keeps a round the judge hasn't saved in this browser only", () => {
        mount()
        typeProTeam("Lincoln")
        act(() => hide())
        expect(onScreen()!.proTeam).toBe("Lincoln")
        expect(titles()).toEqual([])
      })

      it("leaves a copy changed elsewhere alone, but keeps the edits here", () => {
        openSeeded()
        typeProTeam("Mine")
        changeElsewhere()
        act(() => hide())
        expect(titles()).toEqual(["Theirs vs Con"])
        expect(onScreen()!.proTeam).toBe("Mine")
      })

      it("doesn't write over another tab's round when nothing here is waiting", () => {
        mount()
        pause()
        const theirs = JSON.stringify({ ...newRound("Resolved: test", "NSDA"), proTeam: "Other tab" })
        localStorage.setItem(ROUND_STORAGE_KEY, theirs)
        act(() => hide())
        expect(localStorage.getItem(ROUND_STORAGE_KEY)).toBe(theirs)
      })
    })

    describe("Undo changes", () => {
      const offered = (name: string) => [...host.querySelectorAll("button")].some((b) => b.textContent === name)

      it("puts an opened round, and its saved copy, back after auto-saves, and can redo", () => {
        seed("Lincoln", 100)
        mount()
        click(/^Saved rounds \(1\)$/)
        click(/^Open Lincoln vs Con$/)
        expect(offered("Undo changes")).toBe(false)
        typeProTeam("Lincoln A")
        pause()
        typeProTeam("Oops")
        pause()
        expect(titles()).toEqual(["Oops vs Con"])

        click(/^Undo changes$/)
        expect(proTeam().value).toBe("Lincoln")
        expect(host.textContent).toContain("back to how it was when you opened it")
        expect(offered("Undo changes")).toBe(false)
        pause()
        expect(titles()).toEqual(["Lincoln vs Con"])

        click(/^Redo changes$/)
        expect(proTeam().value).toBe("Oops")
        pause()
        expect(titles()).toEqual(["Oops vs Con"])
        expect(offered("Redo changes")).toBe(false)
        expect(offered("Undo changes")).toBe(true)
      })

      it("covers a saved round that was already on screen when the page loaded", () => {
        openSeeded()
        typeProTeam("Oops")
        pause()
        click(/^Undo changes$/)
        expect(proTeam().value).toBe("Lincoln")
      })

      it("changes nothing when the judge says no", () => {
        openSeeded()
        typeProTeam("Mine")
        confirm.mockReturnValue(false)
        click(/^Undo changes$/)
        expect(proTeam().value).toBe("Mine")
      })

      it("stays on the current speech, and moving between speeches isn't a change", () => {
        openSeeded()
        click(/^Next speech/)
        expect(offered("Undo changes")).toBe(false)
        const current = () => host.querySelector(".f2-step.is-current")?.textContent
        const speech = current()
        typeProTeam("Oops")
        click(/^Undo changes$/)
        expect(current()).toBe(speech)
        click(/^Next speech/)
        expect(offered("Redo changes")).toBe(true)
      })

      it("isn't offered for a round first saved here, or once another round is on screen", () => {
        mount()
        typeProTeam("Lincoln")
        click(/^Save round$/)
        typeProTeam("Lincoln AB")
        expect(offered("Undo changes")).toBe(false)
        pause()
        click(/^Saved rounds \(1\)$/)
        click(/^Open Lincoln AB vs Con$/)
        typeProTeam("Lincoln CD")
        expect(offered("Undo changes")).toBe(true)
        click(/^New round$/)
        typeProTeam("Other")
        expect(offered("Undo changes")).toBe(false)
      })

      it("leaves a copy changed elsewhere alone", () => {
        openSeeded()
        typeProTeam("Mine")
        changeElsewhere()
        click(/^Undo changes$/)
        pause()
        expect(proTeam().value).toBe("Lincoln")
        expect(titles()).toEqual(["Theirs vs Con"])
      })
    })

    it("says so when the browser won't store the edit, and still asks before losing it", () => {
      openSeeded()
      typeProTeam("Lincoln AB")
      const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("QuotaExceededError")
      })
      pause()
      expect(host.textContent).toContain("This browser wouldn't save the round.")
      confirm.mockReturnValue(false)
      click(/^New round$/)
      spy.mockRestore()
      expect(confirm).toHaveBeenCalledTimes(1)
      expect(proTeam().value).toBe("Lincoln AB")
    })
  })

  it("asks before replacing unsaved work, and not once it is saved", () => {
    mount()
    typeProTeam("Lincoln")
    confirm.mockReturnValue(false)
    click(/^New round$/)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(proTeam().value).toBe("Lincoln")
    click(/^Save round$/)
    click(/^New round$/)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(proTeam().value).toBe("")
  })

  it("opens and deletes a saved round", () => {
    seed("Lincoln", 100)
    mount()
    click(/^Saved rounds \(1\)$/)
    click(/^Open Lincoln vs Con$/)
    expect(proTeam().value).toBe("Lincoln")
    click(/^Saved rounds \(1\)$/)
    confirm.mockReturnValue(false)
    click(/^Delete Lincoln vs Con$/)
    expect(listSavedRounds()).toHaveLength(1)
    confirm.mockReturnValue(true)
    click(/^Delete Lincoln vs Con$/)
    expect(listSavedRounds()).toEqual([])
    // Still on screen, and savable again.
    expect(proTeam().value).toBe("Lincoln")
    expect(button(/^Save round$/).disabled).toBe(false)
  })

  it("says so when the browser won't store the round", () => {
    mount()
    typeProTeam("Lincoln")
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError")
    })
    click(/^Save round$/)
    spy.mockRestore()
    expect(host.textContent).toContain("This browser wouldn't save the round.")
    expect(button(/^Save round$/).disabled).toBe(false)
  })

  it("shows where each round stands with the account, and notices when one arrives", () => {
    vi.useFakeTimers()
    try {
      const ids = ["Sent", "Waiting", "Huge", "Unknown"].map((team, i) => seed(team, 100 + i))
      const statuses = new Map<string, SavedRoundAccountStatus>([
        [ids[0]!, "saved"],
        [ids[1]!, "unsent"],
        [ids[2]!, "too-large"],
      ])
      const read = () => new Map(statuses)
      act(() => root.render(<Flow2App readAccountStatuses={read} />))
      click(/^Saved rounds \(4\)$/)
      const row = (team: string) =>
        [...host.querySelectorAll(".f2-saved-row")].find((r) => r.textContent?.includes(team))?.textContent
      expect(row("Sent")).toContain("✓ in your account")
      expect(row("Waiting")).toContain("not in your account yet")
      expect(row("Huge")).toContain("only on this device")
      expect(row("Unknown")).not.toContain("account")

      statuses.set(ids[1]!, "saved")
      act(() => void vi.advanceTimersByTime(ACCOUNT_STATUS_POLL_MS))
      expect(row("Waiting")).toContain("✓ in your account")
    } finally {
      vi.useRealTimers()
    }
  })

  it("says nothing about the account when the host page doesn't know", () => {
    seed("Lincoln", 100)
    mount()
    click(/^Saved rounds \(1\)$/)
    expect(host.querySelector(".f2-saved-row")?.textContent).not.toContain("account")
  })

  it("outlines a linked round once the account sync brings it in, leaving the open round alone", () => {
    const id = seed("Lincoln", 100)
    const synced = localStorage.getItem(SAVED_ROUNDS_STORAGE_KEY)!
    localStorage.clear()
    window.history.replaceState(null, "", `/flow2?saved=${id}`)
    mount()
    expect(host.textContent).toContain("isn't on this device")
    act(() => {
      localStorage.setItem(SAVED_ROUNDS_STORAGE_KEY, synced)
      window.dispatchEvent(new StorageEvent("storage", { key: SAVED_ROUNDS_STORAGE_KEY }))
    })
    expect(host.querySelector(".f2-saved-row.is-linked")?.textContent).toContain("Lincoln vs Con")
    expect(host.textContent).not.toContain("isn't on this device")
    expect(proTeam().value).toBe("")
  })
})
