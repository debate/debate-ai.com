/**
 * `loadRoundSpeechDoc`: the linked editor document wins when it loads with
 * content; a failed or blank linked document falls back to the flow's own
 * speech doc, then to the round's other flows.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

const state = vi.hoisted(() => ({
  flows: [] as unknown[],
  selected: 0,
  link: null as { docId: number } | null,
  fetchHtml: vi.fn(),
  scopes: [] as unknown[],
}))

vi.mock("../src/state/store", () => ({
  useFlowStore: { getState: () => ({ flows: state.flows, selected: state.selected }) },
}))
vi.mock("../src/state/speechDocLinks", () => ({
  speechDocLinkScope: (flow: unknown) => {
    state.scopes.push(flow)
    return "scope"
  },
  getSpeechDocLink: () => state.link,
}))
vi.mock("../src/hooks/useSpeechWordStats", () => ({
  fetchLinkedDocumentHtml: (...args: unknown[]) => state.fetchHtml(...args),
}))

import { loadRoundSpeechDoc } from "../src/round/round-speech-docs"

const aff = { id: 1, roundId: 9, speechDocs: { "1AC": "# Flow plan" } }
const neg = { id: 2, roundId: 9, speechDocs: { "1NC": "# Flow off case" } }

beforeEach(() => {
  state.flows = [aff, neg]
  state.selected = 0
  state.link = null
  state.scopes = []
  state.fetchHtml.mockReset()
})

describe("loadRoundSpeechDoc", () => {
  it("returns the linked document's HTML when it has content", async () => {
    state.link = { docId: 77 }
    state.fetchHtml.mockResolvedValue({ html: "<h1>Linked</h1>" })
    expect(await loadRoundSpeechDoc("1AC")).toBe("<h1>Linked</h1>")
    expect(state.fetchHtml).toHaveBeenCalledWith(77)
    expect(state.scopes).toEqual([aff])
  })

  it("falls back to the flow's own speech doc when the linked document is blank", async () => {
    state.link = { docId: 77 }
    state.fetchHtml.mockResolvedValue({ html: "   \n " })
    expect(await loadRoundSpeechDoc("1AC")).toBe("# Flow plan")
  })

  it("falls back, rather than throwing, when the linked document cannot be loaded", async () => {
    state.link = { docId: 77 }
    state.fetchHtml.mockRejectedValue(new Error("404"))
    expect(await loadRoundSpeechDoc("1AC")).toBe("# Flow plan")
  })

  it("does not fetch anything when the speech has no link", async () => {
    expect(await loadRoundSpeechDoc("1AC")).toBe("# Flow plan")
    expect(state.fetchHtml).not.toHaveBeenCalled()
  })

  it("finds the speech on the round's other flow, and null when no flow has it", async () => {
    expect(await loadRoundSpeechDoc("1NC")).toBe("# Flow off case")
    expect(await loadRoundSpeechDoc("2AR")).toBeNull()
  })

  it("is null when no flow is selected", async () => {
    state.flows = []
    expect(await loadRoundSpeechDoc("1AC")).toBeNull()
    expect(state.scopes).toEqual([null])
  })
})
