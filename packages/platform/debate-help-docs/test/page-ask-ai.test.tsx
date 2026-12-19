// @vitest-environment jsdom
/**
 * The toolbar's Ask AI tools sidebar (`components/guides/page-ask-ai.tsx`): no
 * heading or page-title line, the message box and chat buttons, the page's
 * suggested questions and Auto-Suggest switch, and that switch decides whether
 * the questions load as soon as the panel opens.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { PageAskAI } from "../components/guides/page-ask-ai"
import { SUGGEST_QUESTIONS_KEY } from "../components/guides/suggest-questions"
import { TooltipProvider } from "../components/ui/tooltip"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let page: HTMLDivElement
let root: Root
let aiCalls = 0

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

beforeEach(() => {
  aiCalls = 0
  localStorage.clear()
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const reply = (body: unknown) =>
        new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })
      if (String(input).startsWith("/api/docs-answers")) return reply({ answers: [] })
      aiCalls++
      return reply({ text: "1. Is debate calculative?\n2. Is technology purposeless?\n3. What is enframing?\n4. Can we dwell?" })
    }),
  )
  page = document.createElement("div")
  page.className = "synergy-slayer-doc"
  page.textContent = "Heidegger on technology."
  container = document.createElement("div")
  document.body.append(page, container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  page.remove()
  vi.unstubAllGlobals()
})

const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve() })

async function mount(questions: boolean, exports = false) {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <PageAskAI
          markdownUrl="/docs/page.mdx"
          title="9. Debating"
          providers={["claude", "chatgpt"]}
          questions={questions}
          exports={exports}
        />
      </TooltipProvider>,
    )
  })
}

const trigger = () => container.querySelector<HTMLButtonElement>("button.aai-btn")!
const dialog = () => container.querySelector<HTMLElement>("[data-page-ask-ai]")
const open = async () => {
  await act(async () => trigger().click())
  await flush()
}
const questionRows = () => [...container.querySelectorAll("[data-suggested-questions] li > button")]
const toggle = () => container.querySelector<HTMLInputElement>('input[role="switch"]')!

describe("PageAskAI", () => {
  it("has no heading or page-title line, and keeps the message box and chat buttons on the left", async () => {
    await mount(true)
    expect(dialog()).toBeNull()
    await open()

    expect(trigger().getAttribute("aria-expanded")).toBe("true")
    expect(dialog()!.hidden).toBe(false)
    expect(dialog()!.textContent).not.toContain("Ask AI about this page")
    expect(dialog()!.textContent).not.toContain("9. Debating")
    expect(dialog()!.querySelector(".aai-heading")).toBeNull()

    const main = dialog()!.querySelector(".page-ask-ai-main")!
    const questionsCol = dialog()!.querySelector("[data-suggested-questions]")!
    expect(main.querySelector("textarea")).not.toBeNull()
    expect(main.textContent).toContain("Claude")
    expect(main.textContent).toContain("ChatGPT")
    expect(main.contains(toggle())).toBe(false)
    expect(questionsCol.contains(toggle())).toBe(true)
    expect(questionsCol.textContent).toContain("Auto-Suggest")
    expect(main.contains(questionsCol)).toBe(false)
  })

  it("does not ask the AI for questions until asked, when the switch is off (the default)", async () => {
    await mount(true)
    await open()
    expect(toggle().checked).toBe(false)
    expect(aiCalls).toBe(0)
    expect(questionRows()).toHaveLength(0)

    const reveal = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Show suggested questions"))!
    await act(async () => reveal.click())
    await flush()
    expect(aiCalls).toBe(1)
    expect(questionRows().map((row) => row.textContent)).toEqual([
      "Is debate calculative?",
      "Is technology purposeless?",
      "What is enframing?",
      "Can we dwell?",
    ])
    // Showing them once doesn't change the saved preference.
    expect(localStorage.getItem(SUGGEST_QUESTIONS_KEY)).toBeNull()
  })

  it("shows the questions on open once the switch is turned on, and remembers it", async () => {
    await mount(true)
    await open()
    await act(async () => toggle().click())
    await flush()
    expect(localStorage.getItem(SUGGEST_QUESTIONS_KEY)).toBe("on")
    expect(questionRows()).toHaveLength(4)

    // A later visit with the preference on loads them as soon as it opens.
    act(() => root.unmount())
    root = createRoot(container)
    aiCalls = 0
    await mount(true)
    expect(aiCalls).toBe(0)
    await open()
    expect(toggle().checked).toBe(true)
    expect(aiCalls).toBe(1)
    expect(questionRows()).toHaveLength(4)

    // Turning it off hides them again.
    await act(async () => toggle().click())
    expect(localStorage.getItem(SUGGEST_QUESTIONS_KEY)).toBe("off")
    expect(questionRows()).toHaveLength(0)
  })

  it("keeps the questions when the dropdown is closed and reopened", async () => {
    localStorage.setItem(SUGGEST_QUESTIONS_KEY, "on")
    await mount(true)
    await open()
    expect(aiCalls).toBe(1)

    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))
    expect(trigger().getAttribute("aria-expanded")).toBe("false")
    expect(dialog()!.hidden).toBe(true)

    await open()
    expect(dialog()!.hidden).toBe(false)
    expect(aiCalls).toBe(1)
    expect(questionRows()).toHaveLength(4)
  })

  it("stays open when the page body is clicked", async () => {
    await mount(true)
    await open()
    await act(async () => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })))
    expect(trigger().getAttribute("aria-expanded")).toBe("true")
    expect(dialog()!.hidden).toBe(false)
  })

  it("closes on Escape", async () => {
    await mount(true)
    await open()
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))
    expect(trigger().getAttribute("aria-expanded")).toBe("false")
    expect(dialog()!.hidden).toBe(true)
  })

  it("is just the left column, with no switch, where the page has no questions", async () => {
    await mount(false)
    await open()
    expect(dialog()!.querySelector("textarea")).not.toBeNull()
    expect(toggle()).toBeNull()
    expect(dialog()!.querySelector("[data-suggested-questions]")).toBeNull()
    expect(aiCalls).toBe(0)
  })

  it("puts PDF, Word, Markdown and Google Doc icons after Copy page when exports are on", async () => {
    await mount(false, true)
    await open()

    const actions = dialog()!.querySelector(".aai-actions")!
    expect(actions.textContent).toContain("Copy page")
    const exports = actions.querySelector(".page-ask-ai-exports")!
    expect(exports.getAttribute("aria-label")).toBe("Export page")
    expect(
      [...exports.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Export as PDF",
      "Export as Word (.docx)",
      "Export as Markdown (.md)",
      "Export as Google Doc",
    ])
    // Icons only — no text labels on the buttons.
    for (const button of exports.querySelectorAll("button")) {
      expect(button.textContent?.trim()).toBe("")
      expect(button.querySelector("svg")).not.toBeNull()
    }
  })

  it("shows a descriptive tooltip for each export icon", async () => {
    await mount(false, true)
    await open()

    const pdf = dialog()!.querySelector<HTMLButtonElement>('button[aria-label="Export as PDF"]')!
    await act(async () => {
      pdf.focus()
      pdf.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))
    })
    await flush()

    const tip = document.querySelector<HTMLElement>('[data-slot="tooltip-content"]')
    expect(tip?.textContent).toContain("Export as PDF")
    expect(tip?.textContent).toContain("Save as PDF")
  })

  it("does not show export icons when exports are off", async () => {
    await mount(false, false)
    await open()
    expect(dialog()!.querySelector(".page-ask-ai-exports")).toBeNull()
  })
})
