/** @vitest-environment jsdom */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { SentenceSelect, selectSentence, sentenceForDoubleClick } from "../components/guides/sentence-select"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const PAGE = `
<div data-docs-zoom="" id="page">
  <p id="p1"><span data-sentence="1" id="s1">First <em id="em">sentence</em> has several words.</span> <span data-sentence="2" id="s2">Second sentence <a href="/x" id="link">links</a> out.</span></p>
  <p id="plain">Text with no sentence wrapper at all.</p>
  <input id="field" value="typed words" />
</div>
<div id="outside"><span data-sentence="9" id="s9">Outside the page text.</span></div>`

let container: HTMLDivElement
let root: Root | null = null

beforeEach(() => {
  container = document.createElement("div")
  container.innerHTML = PAGE
  document.body.append(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  document.documentElement.removeAttribute("data-debate-auto-highlight")
  document.documentElement.removeAttribute("data-debate-auto-summary-tag")
  window.getSelection()?.removeAllRanges()
})

const $ = (id: string) => document.getElementById(id)!
const page = () => $("page")

/** Selects `word` inside `node`'s first text node, like the browser does on the second click. */
function selectWord(node: Element, word: string) {
  const text = [...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && child.textContent!.includes(word))!
  const start = text.textContent!.indexOf(word)
  const range = document.createRange()
  range.setStart(text, start)
  range.setEnd(text, start + word.length)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
}

function doubleClick(target: Element, init: MouseEventInit = {}) {
  const event = new MouseEvent("dblclick", { bubbles: true, cancelable: true, button: 0, ...init })
  act(() => {
    target.dispatchEvent(event)
  })
  return event
}

describe("sentenceForDoubleClick", () => {
  it("finds the sentence the selected word is in", () => {
    selectWord($("s1"), "several")
    const event = new MouseEvent("dblclick", { button: 0 })
    Object.defineProperty(event, "target", { value: $("s1") })
    expect(sentenceForDoubleClick(event, page(), window.getSelection())?.id).toBe("s1")
  })

  it("falls back to the click target when nothing is selected", () => {
    const event = new MouseEvent("dblclick", { button: 0 })
    Object.defineProperty(event, "target", { value: $("em") })
    expect(sentenceForDoubleClick(event, page(), window.getSelection())?.id).toBe("s1")
  })

  it("leaves a selection that crosses sentences to the browser", () => {
    const range = document.createRange()
    range.setStart($("s1").firstChild!, 0)
    range.setEnd($("s2").firstChild!, 3)
    window.getSelection()!.addRange(range)
    const event = new MouseEvent("dblclick", { button: 0 })
    Object.defineProperty(event, "target", { value: $("s1") })
    expect(sentenceForDoubleClick(event, page(), window.getSelection())).toBeNull()
  })

  it("ignores other buttons, modifier keys, links, fields and text outside the page", () => {
    const at = (target: Element, init: MouseEventInit = {}) => {
      const event = new MouseEvent("dblclick", { button: 0, ...init })
      Object.defineProperty(event, "target", { value: target })
      return sentenceForDoubleClick(event, page(), null)
    }
    expect(at($("s1"), { button: 1 })).toBeNull()
    for (const key of ["shiftKey", "altKey", "ctrlKey", "metaKey"] as const) expect(at($("s1"), { [key]: true })).toBeNull()
    expect(at($("link"))).toBeNull()
    expect(at($("field"))).toBeNull()
    expect(at($("s9"))).toBeNull()
    expect(at($("plain"))).toBeNull()
    expect(at($("s2"))?.id).toBe("s2")
  })
})

describe("selectSentence", () => {
  it("selects the whole contents of the sentence", () => {
    selectSentence($("s1"), window.getSelection())
    expect(window.getSelection()!.toString()).toBe("First sentence has several words.")
  })

  it("does nothing without a selection object", () => {
    expect(() => selectSentence($("s1"), null)).not.toThrow()
  })
})

describe("SentenceSelect", () => {
  const mount = () => {
    root = createRoot(document.createElement("div"))
    act(() => root!.render(<SentenceSelect />))
  }

  it("selects the whole sentence when a word is double-clicked", () => {
    mount()
    selectWord($("s2"), "Second")
    doubleClick($("s2"))
    expect(window.getSelection()!.toString()).toBe("Second sentence links out.")
  })

  it("selects across inline formatting inside the sentence", () => {
    mount()
    selectWord($("em"), "sentence")
    doubleClick($("em"))
    expect(window.getSelection()!.toString()).toBe("First sentence has several words.")
  })

  it("keeps the browser's word selection on a link, in a field, outside the text and with Shift held", () => {
    mount()
    selectWord($("s2"), "Second")
    doubleClick($("link"))
    doubleClick($("s9"))
    doubleClick($("s2"), { shiftKey: true })
    expect(window.getSelection()!.toString()).toBe("Second")
  })

  it("keeps the word selection on text with no sentence wrapper", () => {
    mount()
    selectWord($("plain"), "Text")
    doubleClick($("plain"))
    expect(window.getSelection()!.toString()).toBe("Text")
  })

  it("steps aside while an auto mark mode or the Summary tag mode is on, so it doesn't fight the marking", () => {
    mount()
    for (const mode of ["data-debate-auto-highlight", "data-debate-auto-summary-tag"]) {
      document.documentElement.setAttribute(mode, "on")
      selectWord($("s2"), "Second")
      doubleClick($("s2"))
      expect(window.getSelection()!.toString()).toBe("Second")
      document.documentElement.removeAttribute(mode)
    }
  })

  it("leaves a double-click another handler already took", () => {
    mount()
    document.addEventListener("dblclick", (event) => event.preventDefault(), { once: true, capture: true })
    selectWord($("s2"), "Second")
    doubleClick($("s2"))
    expect(window.getSelection()!.toString()).toBe("Second")
  })

  it("stops listening when unmounted", () => {
    mount()
    act(() => root!.unmount())
    root = null
    selectWord($("s2"), "Second")
    doubleClick($("s2"))
    expect(window.getSelection()!.toString()).toBe("Second")
  })
})
