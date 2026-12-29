// @vitest-environment jsdom
/**
 * @fileoverview Tests for the round editor's form hook (`useRoundEditorForm`)
 * and a smoke-plus-behaviour render of `RoundEditorDialog` with its real
 * sections.
 *
 * Round setup is persisted (CLAUDE.md: "Round setup and export shapes are
 * persisted"), so these pin what a submit writes into the real flow store:
 * the created round (title/slug/judges/spectators), its generated flow,
 * archiving of the previous flows, the edit-mode update, and the invite
 * dispatch for newly-added people.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => createElement("img", { alt: props.alt as string }),
}))

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }))
vi.mock("sonner", () => ({ toast }))

const invites = vi.hoisted(() => ({ sendRoundInvites: vi.fn() }))
vi.mock("../src/round/round-invite-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/round/round-invite-client")>()
  return { ...actual, sendRoundInvites: invites.sendRoundInvites }
})

/** An answered invite request; lists left out are empty. */
const reached = (lists: Partial<Record<"notified" | "emailed" | "skipped" | "failed", string[]>>) => ({
  ok: true, notified: [], emailed: [], skipped: [], failed: [], ...lists,
})

import { useRoundEditorForm } from "../src/dialogs/CreateRoundDialog/useRoundEditorForm"
import { RoundEditorDialog } from "../src/dialogs/CreateRoundDialog"
import { useFlowStore } from "../src/state/store"
import { settings } from "../src/state/settings"
import type { Flow, Round } from "../src/types/flow"
import { cleanup, renderHook, run, flush, mount, bodyText, buttonByText, click } from "./dom-helpers"

const NOW = 1_760_000_000_000

function makeFlow(id: number, extra: Partial<Flow> = {}): Flow {
  return {
    content: `Flow ${id}`,
    level: 0,
    columns: ["1AC", "1NC"],
    invert: false,
    focus: false,
    index: 0,
    lastFocus: [],
    children: [],
    id,
    ...extra,
  }
}

function makeRound(id: number, extra: Partial<Round> = {}): Round {
  return {
    id,
    tournamentName: "Glenbrooks",
    roundLevel: "Octafinals",
    debaters: { aff: ["a1@x.com", "a2@x.com"], neg: ["n1@x.com", ""] },
    schools: { aff: ["Lynbrook", "Lynbrook"], neg: ["Harker", "Harker"] },
    judges: ["j1@x.com"],
    spectators: ["s1@x.com"],
    flowIds: [1],
    timestamp: NOW,
    status: "active",
    slug: "glenbrooks/lynbrook-harker",
    isPrivate: true,
    winner: "neg",
    ...extra,
  }
}

let alertSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  localStorage.clear()
  useFlowStore.setState({ flows: [], rounds: [], selected: 0 })
  settings.setValue("debateStyle", 0)
  nav.push.mockReset()
  toast.success.mockReset()
  toast.error.mockReset()
  invites.sendRoundInvites.mockReset()
  invites.sendRoundInvites.mockResolvedValue(reached({}))
  alertSpy = vi.fn()
  vi.stubGlobal("alert", alertSpy)
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

type Props = { open: boolean; roundId?: number }

async function renderForm(props: Props, onOpenChange = vi.fn()) {
  const hook = await renderHook((p: Props) => useRoundEditorForm(p.open, onOpenChange, p.roundId), props)
  return { hook, onOpenChange, f: () => hook.result.current }
}

async function fillValid(f: () => ReturnType<typeof useRoundEditorForm>) {
  await run(() => {
    f().setTournamentName("TOC")
    f().setAffDebater1("aff1@x.com")
    f().setAffDebater2("aff2@x.com")
    f().setNegDebater1("neg1@x.com")
    f().setAffSchool("Lynbrook")
    f().setNegSchool("Harker")
    f().setJudgeEmails(["judge@x.com", ""])
    f().setSpectatorEmails(["spec@x.com", ""])
  })
}

describe("useRoundEditorForm — validation", () => {
  it("rejects a submit missing the tournament, round level, debaters, judge or with a bad email", async () => {
    const { f, onOpenChange } = await renderForm({ open: true })
    await run(() => f().handleSubmit())
    expect(alertSpy).toHaveBeenLastCalledWith("Please enter a tournament name")

    await run(() => f().setTournamentName("TOC"))
    await run(() => f().setRoundLevel(""))
    await run(() => f().handleSubmit())
    expect(alertSpy).toHaveBeenLastCalledWith("Please select a round level")

    await run(() => f().setRoundLevel("Prelim 2"))
    await run(() => f().handleSubmit())
    expect(alertSpy).toHaveBeenLastCalledWith("Please enter emails for at least one debater per side")

    await run(() => {
      f().setAffDebater1("a@x.com")
      f().setNegDebater1("n@x.com")
    })
    await run(() => f().handleSubmit())
    expect(alertSpy).toHaveBeenLastCalledWith("Please enter at least one judge email")

    await run(() => f().setJudgeEmails(["not-an-email"]))
    await run(() => f().handleSubmit())
    expect(alertSpy).toHaveBeenLastCalledWith("Invalid email format: not-an-email")

    expect(onOpenChange).not.toHaveBeenCalled()
    expect(useFlowStore.getState().rounds).toEqual([])
  })
})

describe("useRoundEditorForm — create", () => {
  it("creates an active round with a generated title/slug and one flow, archiving existing flows", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW)
    useFlowStore.setState({ flows: [makeFlow(1)] })
    invites.sendRoundInvites.mockResolvedValue(reached({ notified: ["a"], emailed: ["b", "c"] }))
    const { f, onOpenChange } = await renderForm({ open: true })
    await fillValid(f)
    await run(() => f().setIsPrivate(true))
    await run(() => f().handleSubmit())
    await flush()

    const { rounds, flows } = useFlowStore.getState()
    expect(rounds).toHaveLength(1)
    const round = rounds[0]
    expect(round).toMatchObject({
      tournamentName: "TOC",
      roundLevel: "Prelim 1",
      judges: ["judge@x.com"],
      spectators: ["spec@x.com"],
      status: "active",
      isPrivate: true,
      schools: { aff: ["Lynbrook", "Lynbrook"], neg: ["Harker", "Harker"] },
    })
    expect(round.title).toContain("TOC - Prelim 1 - Lynbrook vs Harker")
    expect(round.slug).toBeTruthy()
    expect(flows.map((fl) => [fl.id, fl.archived])).toEqual([
      [1, true],
      [NOW, false],
    ])
    // The new round's flow is the open one, not the archived flow before it.
    expect(useFlowStore.getState().selected).toBe(1)
    const created = flows[1]
    expect(created.roundId).toBe(round.id)
    expect(created.content).toMatch(/^TOC - Prelim 1 - /)
    expect(created.children.length).toBeGreaterThan(0)
    expect(JSON.parse(localStorage.getItem("flows")!)).toHaveLength(2)

    expect(invites.sendRoundInvites).toHaveBeenCalledWith({
      emails: ["aff1@x.com", "aff2@x.com", "neg1@x.com", "", "judge@x.com", "spec@x.com"],
      tournamentName: "TOC",
      roundLevel: "Prelim 1",
      slug: round.slug,
    })
    expect(toast.success).toHaveBeenCalledWith("Notified 1 registered user, emailed 2 invites")
    expect(nav.push).toHaveBeenCalledWith(`/debate/${round.slug}`)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    // The form resets after creating.
    expect(f().tournamentName).toBe("")
    expect(f().judgeEmails).toEqual([""])
  })

  it("toasts singular/plural invite summaries and stays quiet when there was nobody to invite", async () => {
    invites.sendRoundInvites.mockResolvedValueOnce(reached({ emailed: ["x"] }))
    const a = await renderForm({ open: true })
    await fillValid(a.f)
    await run(() => a.f().handleSubmit())
    await flush()
    expect(toast.success).toHaveBeenLastCalledWith("emailed 1 invite")

    invites.sendRoundInvites.mockResolvedValueOnce(reached({ notified: ["p", "q"] }))
    await fillValid(a.f)
    await run(() => a.f().handleSubmit())
    await flush()
    expect(toast.success).toHaveBeenLastCalledWith("Notified 2 registered users")

    invites.sendRoundInvites.mockResolvedValueOnce(reached({}))
    await fillValid(a.f)
    await run(() => a.f().handleSubmit())
    await flush()
    expect(toast.success).toHaveBeenCalledTimes(2)
  })

  it("says why invites weren't sent, and Try again resends them", async () => {
    invites.sendRoundInvites.mockResolvedValueOnce({ ok: false, reason: "signed-out" })
    const { f, onOpenChange } = await renderForm({ open: true })
    await fillValid(f)
    await run(() => f().handleSubmit())
    await flush()
    // The round itself is created either way.
    expect(useFlowStore.getState().rounds).toHaveLength(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(toast.success).not.toHaveBeenCalled()
    const [message, options] = toast.error.mock.calls[0] as [string, { action: { label: string; onClick: () => void } }]
    expect(message).toContain("Sign in")
    expect(options.action.label).toBe("Try again")

    invites.sendRoundInvites.mockResolvedValueOnce(reached({ notified: ["p"] }))
    await run(() => options.action.onClick())
    await flush()
    expect(invites.sendRoundInvites.mock.calls[1]).toEqual(invites.sendRoundInvites.mock.calls[0])
    expect(toast.success).toHaveBeenCalledWith("Notified 1 registered user")
  })

  it("names who was missed, and retries only the ones that may still work", async () => {
    invites.sendRoundInvites.mockResolvedValueOnce(
      reached({ notified: ["aff1@x.com"], failed: ["neg1@x.com"], skipped: ["judge@x.com"] }),
    )
    const { f } = await renderForm({ open: true })
    await fillValid(f)
    await run(() => f().handleSubmit())
    await flush()
    expect(toast.success).toHaveBeenCalledWith("Notified 1 registered user")
    const [failed, skipped] = toast.error.mock.calls as Array<[string, { action?: { onClick: () => void } }]>
    expect(failed[0]).toContain("neg1@x.com")
    expect(skipped[0]).toContain("judge@x.com")
    expect(skipped[1].action).toBeUndefined()

    await run(() => failed[1].action!.onClick())
    expect(invites.sendRoundInvites).toHaveBeenLastCalledWith(expect.objectContaining({ emails: ["neg1@x.com"], tournamentName: "TOC" }))
  })

  it("saves the chosen debate style as the default and uses that style's columns", async () => {
    const { f } = await renderForm({ open: true })
    await fillValid(f)
    const options = (settings.data.debateStyle as unknown as { detail: { options: string[] } }).detail.options
    const last = options.length - 1
    await run(() => f().setDebateStyleIndex(last))
    await run(() => f().handleSubmit())
    expect(settings.data.debateStyle.value).toBe(last)
    expect(useFlowStore.getState().flows[0].columns.length).toBeGreaterThan(0)
  })

  it("adds judge slots for elimination rounds and trims them back for prelims", async () => {
    const { f } = await renderForm({ open: true })
    await run(() => f().setRoundLevel("Quarterfinals"))
    expect(f().judgeEmails).toEqual(["", "", ""])
    await run(() => f().setRoundLevel("Semifinals"))
    expect(f().judgeEmails).toEqual(["", "", ""])
    await run(() => f().setRoundLevel("Prelim 3"))
    expect(f().judgeEmails).toEqual([""])

    // Filled panel slots are kept when going back to a prelim.
    await run(() => f().setRoundLevel("Finals"))
    await run(() => f().setJudgeEmails(["a@x.com", "b@x.com", ""]))
    await run(() => f().setRoundLevel("Prelim 1"))
    expect(f().judgeEmails).toEqual(["a@x.com", "b@x.com", ""])
  })

  it("resets the form when the dialog closes", async () => {
    const { hook, f } = await renderForm({ open: true })
    await fillValid(f)
    await hook.rerender({ open: false })
    expect(f().tournamentName).toBe("")
    expect(f().affDebater1).toBe("")
    expect(f().spectatorEmails).toEqual([])
  })
})

describe("useRoundEditorForm — edit", () => {
  it("loads the round being edited, lists its flows and selects one", async () => {
    useFlowStore.setState({ flows: [makeFlow(9), makeFlow(1)], rounds: [makeRound(5)] })
    const { f, onOpenChange } = await renderForm({ open: true, roundId: 5 })
    expect(f()).toMatchObject({
      tournamentName: "Glenbrooks",
      roundLevel: "Octafinals",
      affDebater1: "a1@x.com",
      negSchool: "Harker",
      judgeEmails: ["j1@x.com"],
      spectatorEmails: ["s1@x.com"],
      isPrivate: true,
      winner: "neg",
    })
    expect(f().roundFlows.map((fl) => fl.id)).toEqual([1])
    await run(() => f().selectRoundFlow(makeFlow(1)))
    expect(useFlowStore.getState().selected).toBe(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    onOpenChange.mockClear()
    await run(() => f().selectRoundFlow(makeFlow(404)))
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("fills defaults for a round with no schools/judges/spectators and keeps judge slots in edit mode", async () => {
    useFlowStore.setState({
      rounds: [makeRound(5, { schools: undefined, judges: [], spectators: undefined, isPrivate: undefined, winner: undefined })],
    })
    const { f } = await renderForm({ open: true, roundId: 5 })
    expect(f()).toMatchObject({ affSchool: "", judgeEmails: [""], spectatorEmails: [], isPrivate: false, winner: "none" })
    await run(() => f().setRoundLevel("Finals"))
    expect(f().judgeEmails).toEqual([""])
  })

  it("updates the round and invites only the people added since", async () => {
    useFlowStore.setState({ flows: [makeFlow(1)], rounds: [makeRound(5)] })
    const { f, onOpenChange } = await renderForm({ open: true, roundId: 5 })
    await run(() => {
      f().setJudgeEmails(["j1@x.com", "j2@x.com"])
      f().setSpectatorEmails(["s1@x.com", "s2@x.com", " "])
      f().setWinner("none")
    })
    await run(() => f().handleSubmit())
    const round = useFlowStore.getState().rounds[0]
    expect(round.judges).toEqual(["j1@x.com", "j2@x.com"])
    expect(round.spectators).toEqual(["s1@x.com", "s2@x.com"])
    expect(round.winner).toBeUndefined()
    expect(invites.sendRoundInvites).toHaveBeenCalledWith({
      emails: ["j2@x.com", "s2@x.com"],
      tournamentName: "Glenbrooks",
      roundLevel: "Octafinals",
      slug: "glenbrooks/lynbrook-harker",
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(nav.push).not.toHaveBeenCalled()
  })

  it("sends no invites when nobody new was added, and handles a missing slug", async () => {
    useFlowStore.setState({ rounds: [makeRound(5, { slug: undefined })] })
    const { f } = await renderForm({ open: true, roundId: 5 })
    await run(() => f().setWinner("aff"))
    await run(() => f().handleSubmit())
    expect(invites.sendRoundInvites).not.toHaveBeenCalled()
    expect(useFlowStore.getState().rounds[0].winner).toBe("aff")

    await run(() => f().setJudgeEmails(["j1@x.com", "new@x.com"]))
    await run(() => f().handleSubmit())
    expect(invites.sendRoundInvites).toHaveBeenCalledWith(expect.objectContaining({ emails: ["new@x.com"], slug: "" }))
  })
})

describe("useRoundEditorForm — live stream", () => {
  /** The bodies PUT to `/api/live-rounds`, answered with `status`. */
  function stubLiveRounds(status: number) {
    const sent: Array<{ enabled: boolean; isPrivate: boolean }> = []
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/live-rounds" && init?.method === "PUT") sent.push(JSON.parse(String(init.body)))
      return { ok: status === 200, status, json: async () => ({ id: "glenbrooks-lynbrook-harker" }) }
    }))
    return sent
  }

  async function edit(round: Partial<Round>, change: (form: ReturnType<typeof useRoundEditorForm>) => void) {
    useFlowStore.setState({ rounds: [makeRound(5, { isPrivate: false, ...round })] })
    const { f } = await renderForm({ open: true, roundId: 5 })
    await run(() => change(f()))
    await run(() => f().handleSubmit())
    await flush()
    return useFlowStore.getState().rounds[0]
  }

  it("says when switching the stream off didn't reach the server", async () => {
    const sent = stubLiveRounds(503)
    const round = await edit({ liveStream: true }, (form) => form.setLiveStream(false))
    expect(sent).toMatchObject([{ enabled: false, isPrivate: false }])
    expect(round).toMatchObject({ liveStream: false, hasLiveStreamed: true })
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("is off, so it may still be on"), expect.anything())
  })

  it("sends a round's new privacy after its stream was switched off, since the replay is still up", async () => {
    const sent = stubLiveRounds(200)
    await edit({ liveStream: false, hasLiveStreamed: true }, (form) => form.setIsPrivate(true))
    expect(sent).toMatchObject([{ enabled: false, isPrivate: true }])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it("sends nothing for a round that was never streamed", async () => {
    const sent = stubLiveRounds(503)
    const round = await edit({}, (form) => form.setIsPrivate(true))
    expect(sent).toEqual([])
    expect(round).not.toHaveProperty("hasLiveStreamed")
    expect(toast.error).not.toHaveBeenCalled()
  })

  it("marks a round created with the stream on, and stays quiet when that didn't reach the server", async () => {
    const sent = stubLiveRounds(503)
    const { f } = await renderForm({ open: true })
    await fillValid(f)
    await run(() => {
      f().setLiveStream(true)
      f().setIsPrivate(true)
    })
    await run(() => f().handleSubmit())
    await flush()
    expect(sent).toMatchObject([{ enabled: true, isPrivate: true }])
    expect(useFlowStore.getState().rounds[0].hasLiveStreamed).toBe(true)
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe("RoundEditorDialog", () => {
  it("renders the create form with its sections and validates on submit", async () => {
    await mount(createElement(RoundEditorDialog, { open: true, onOpenChange: vi.fn() }))
    await flush()
    const text = bodyText()
    expect(text).toContain("Create New Round")
    expect(text).toContain("Create Round & Invite")
    expect(text).toContain("Public")
    await click(buttonByText("Create Round & Invite"))
    expect(alertSpy).toHaveBeenCalledWith("Please enter a tournament name")
  })

  it("renders the edit form with the round's flows and winner section", async () => {
    useFlowStore.setState({ flows: [makeFlow(1, { content: "Round flow A" })], rounds: [makeRound(5)] })
    const onOpenChange = vi.fn()
    await mount(createElement(RoundEditorDialog, { open: true, onOpenChange, roundId: 5 }))
    await flush()
    const text = bodyText()
    expect(text).toContain("Edit Round")
    expect(text).toContain("Update Round")
    expect(text).toContain("Private")
    expect(text).toContain("Round flow A")
    await click(buttonByText("Round flow A"))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
