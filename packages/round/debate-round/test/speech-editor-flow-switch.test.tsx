// @vitest-environment jsdom
/**
 * @fileoverview Speech docs of different flows in the real Debate Editor
 * engine: every flow of a format has a "1AC", and the engine is one shared
 * instance, so switching flows (or speeches) must swap the text on screen and
 * keep each edit with the flow and speech it was typed in.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

// jsdom lacks the layout observers and media queries the engine wires at boot.
class NoopObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return []
  }
}
globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver
globalThis.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia
Element.prototype.scrollIntoView ??= function scrollIntoView() {}
document.elementFromPoint ??= () => null

// The package doesn't export its live view, and jsdom can't type into one, so
// this test reaches for the singleton the panes themselves mount.
import { getEngineModule } from "../../../research/debate-editor/src/react/singleton"
import { FlowMainContent } from "../src/layout/FlowMainContent"
import { SpeechDocPanel } from "../src/layout/SpeechDocPanel"
import { useSpeechHandlers } from "../src/hooks/useSpeechHandlers"
import { useSplitModeHandlers } from "../src/hooks/useSplitModeHandlers"
import { useFlowStore } from "../src/state/store"
import type { Flow } from "../src/types/flow"
import { cleanup, mount, run } from "./dom-helpers"

function makeFlow(id: number, speechDocs: Record<string, string> = {}): Flow {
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
    speechDocs,
  }
}

/** The main column in single-pane mode, wired to the store as the page does. */
function MainColumn() {
  const { flows, selected, updateFlowById } = useFlowStore()
  const split = useSplitModeHandlers(flows, selected, updateFlowById)
  const flow = flows[selected] ?? null
  return (
    <FlowMainContent
      currentFlow={flow}
      splitMode
      singlePaneMode
      leftSpeech={split.getLeftSpeech()}
      rightSpeech={split.getRightSpeech()}
      leftContent={flow?.speechDocs?.[split.getLeftSpeech()] || ""}
      onUpdateLeftSpeech={split.handleUpdateLeftSpeech}
    />
  )
}

/** The speech panel, wired to the store as the page does. */
function SpeechPanel({ speech }: { speech: string }) {
  const { flows, selected, updateFlowById } = useFlowStore()
  const { handleUpdateSpeechDoc } = useSpeechHandlers(flows, selected, speech, updateFlowById)
  return (
    <SpeechDocPanel
      selectedSpeech={speech}
      viewMode={"read" as never}
      quoteView={false}
      content={flows[selected]?.speechDocs?.[speech] || ""}
      currentFlow={flows[selected] ?? null}
      onClose={() => {}}
      onUpdateContent={handleUpdateSpeechDoc}
      onViewModeChange={() => {}}
      onQuoteViewToggle={() => {}}
      onShareSpeech={() => {}}
    />
  )
}

/** The engine's live view, which is what typing dispatches to. */
function view() {
  const found = getEngineModule()?.getActiveView()
  if (!found) throw new Error("no live editor view")
  return found
}
const shown = () => view().state.doc.textContent
const type = (text: string) => run(() => view().dispatch(view().state.tr.insertText(text, 1)))
const ready = () =>
  vi.waitFor(
    () => {
      if (!document.querySelector(".dec-cardmirror-viewport #editor .ProseMirror")) throw new Error("editor not mounted")
      if (document.body.textContent?.includes("Loading editor…")) throw new Error("still loading")
    },
    { timeout: 30_000 },
  )
const docs = () => useFlowStore.getState().flows.map((f) => f.speechDocs)

beforeEach(() => {
  // A fresh profile starts the UI tour, which polls past the test's end.
  localStorage.setItem("pmd-settings", JSON.stringify({ hasSeenUiTour: true, hasSeenVerbatimNudge: true }))
})
afterEach(() => cleanup())

describe("speech docs across flows", () => {
  it("shows the second flow's empty 1AC and keeps each flow's edits apart", async () => {
    useFlowStore.setState({ flows: [makeFlow(1001), makeFlow(1002)], selected: 0 })
    await mount(<MainColumn />)
    await ready()
    await type("first flow")

    // Switched inside the editor's 400 ms report delay.
    await run(() => useFlowStore.setState({ selected: 1 }))
    await ready()
    await vi.waitFor(() => expect(shown()).toBe(""))
    expect(docs()[0]?.["1AC"]).toContain("first flow")
    expect(docs()[1]?.["1AC"]).toBeUndefined()

    await type("second flow")
    await run(() => useFlowStore.setState({ selected: 0 }))
    await ready()
    await vi.waitFor(() => expect(shown()).toBe("first flow"))
    expect(docs()[1]?.["1AC"]).toContain("second flow")
    expect(docs()[1]?.["1AC"]).not.toContain("first flow")
  }, 60_000)

  it("keeps the speech panel's last edit in the speech it was typed in", async () => {
    useFlowStore.setState({ flows: [makeFlow(2001)], selected: 0 })
    const page = await mount(<SpeechPanel speech="1AC" />)
    await ready()
    await type("aff case")
    await page.rerender(<SpeechPanel speech="1NC" />)
    await ready()
    await vi.waitFor(() => expect(shown()).toBe(""))
    expect(docs()[0]?.["1AC"]).toContain("aff case")
    expect(docs()[0]?.["1NC"]).toBeUndefined()
  }, 60_000)
})
