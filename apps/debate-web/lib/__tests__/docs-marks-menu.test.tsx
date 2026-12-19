// @vitest-environment jsdom
/**
 * The Synergy Slayer marking tools
 * (`packages/platform/debate-help-docs/components/guides/highlight-toggle.tsx`): the
 * Marks menu's single Show annotations switch (underlining, highlighting,
 * short highlighting, emphasized words and summary tags together, with the
 * old per-kind stored choices migrated), the auto modes inside it that toggle each selection, the Summary tag
 * mode (AI-suggested, editable summaries saved on highlights), AI marks and
 * Reset to default highlighting and Remove all marks.
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const generate = vi.fn()
vi.mock("../../../../packages/platform/debate-help-docs/components/guides/docs-ai", () => ({
  generateWithSite: (...args: unknown[]) => generate(...args),
  readableText: (root: Element | null) => root?.textContent ?? "",
}))

const swoosh = vi.fn()
vi.mock("../../../../packages/platform/debate-help-docs/components/guides/auto-highlight-swoosh", () => ({
  playAutoHighlightSwoosh: () => swoosh(),
}))

const { HIGHLIGHT_INIT_SCRIPT, MarksMenu } = await import(
  "../../../../packages/platform/debate-help-docs/components/guides/highlight-toggle"
)
const { clearMarkHistory } = await import("../../../../packages/platform/debate-help-docs/components/guides/mark-history")

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let toolbar: HTMLDivElement
let page: HTMLDivElement
let root: Root
const html = document.documentElement

beforeEach(() => {
  clearMarkHistory()
  localStorage.clear()
  for (const name of ["annotations", "highlights", "underlines", "short-highlights", "emphasis", "summary-tags", "minimize-unread", "auto-highlight", "auto-underline", "auto-short-highlight", "auto-emphasis", "auto-summary-tag", "auto-frame"])
    html.removeAttribute(`data-debate-${name}`)
  page = document.createElement("div")
  page.className = "synergy-slayer-doc"
  page.innerHTML = '<p id="p">The plan <mark class="debate-hl">solves warming</mark> now.</p>'
  toolbar = document.createElement("div")
  document.body.append(toolbar, page)
  root = createRoot(toolbar)
  act(() => root.render(<MarksMenu />))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ""
  generate.mockReset()
  swoosh.mockReset()
})

const button = (text: string) =>
  Array.from(toolbar.querySelectorAll("button")).find((b) => b.textContent?.includes(text))!
const click = (el: Element) => act(() => (el as HTMLElement).click())
const trigger = () => toolbar.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!
/** A menu item by its exact label, opening the menu first if needed. */
function item(label: string) {
  if (!toolbar.querySelector('[role="menu"]')) click(trigger())
  return Array.from(toolbar.querySelectorAll<HTMLElement>('[role="menu"] button')).find(
    (el) => el.querySelector("span")?.textContent === label || el.textContent?.trim() === label,
  )!
}

async function selectAndRelease(node: Node, start: number, end: number) {
  const range = document.createRange()
  range.setStart(node, start)
  range.setEnd(node, end)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
}

describe("Marks menu", () => {
  it("opens as a tools sidebar panel under the topbar (not a floating dropdown)", () => {
    click(trigger())
    const menu = toolbar.querySelector('[role="menu"]')!
    expect(menu.getAttribute("data-docs-tools-sidebar-panel")).toBe("Marks")
    expect(menu.className).toContain("docs-tools-sidebar-panel")
    expect(menu.className).not.toContain("absolute")
  })

  it("lists Show annotations first, then the auto modes, Summary tag and Minimize unread", () => {
    click(trigger())
    const labels = Array.from(toolbar.querySelectorAll('[role="menuitemcheckbox"] span:first-of-type')).map((el) => el.textContent)
    expect(labels).toEqual([
      "Show annotations",
      "Underline",
      "Highlight",
      "Lowlight",
      "Emphasize words",
      "Summary tag",
      "Minimize unread",
    ])
    expect(Array.from(toolbar.querySelectorAll("button")).some((b) => /^(Underlining|Highlighting|Short highlighting|Emphasizing words|Summary tags)/.test(b.textContent ?? ""))).toBe(false)
  })

  it("nests Edit and Flow chart under Marks when those page tools are passed in", () => {
    act(() =>
      root.render(
        <MarksMenu
          pageTools={
            <>
              <button type="button">
                <span>Edit</span>
              </button>
              <button type="button">
                <span>Flow chart</span>
              </button>
            </>
          }
        />,
      ),
    )
    click(trigger())
    const menu = toolbar.querySelector('[role="menu"]')!
    const labels = Array.from(menu.querySelectorAll("button")).map(
      (el) => el.querySelector("span")?.textContent ?? el.textContent,
    )
    expect(labels).toContain("Edit")
    expect(labels).toContain("Flow chart")
    expect(menu.textContent).toMatch(/Page/)
  })

  it("switches every kind of annotation on and off together and remembers it", () => {
    const kinds = ["highlights", "underlines", "short-highlights", "emphasis", "summary-tags"]
    expect(item("Show annotations").getAttribute("aria-checked")).toBe("true")
    expect(item("Show annotations").textContent).toContain("On")
    click(item("Show annotations"))
    expect(item("Show annotations").getAttribute("aria-checked")).toBe("false")
    expect(item("Show annotations").textContent).toContain("Off")
    expect(html.getAttribute("data-debate-annotations")).toBe("off")
    for (const kind of kinds) expect(html.getAttribute(`data-debate-${kind}`)).toBe("off")
    expect(localStorage.getItem("debate-docs-annotations")).toBe("off")
    click(item("Show annotations"))
    expect(html.getAttribute("data-debate-annotations")).toBe("on")
    for (const kind of kinds) expect(html.getAttribute(`data-debate-${kind}`)).toBe("on")
    expect(localStorage.getItem("debate-docs-annotations")).toBe("on")
    for (const kind of kinds) expect(localStorage.getItem(`debate-docs-${kind}`)).toBeNull()
  })

  it("restores a stored off before paint, for every kind", () => {
    localStorage.setItem("debate-docs-annotations", "off")
    new Function(HIGHLIGHT_INIT_SCRIPT)()
    for (const name of ["annotations", "highlights", "underlines", "short-highlights", "emphasis", "summary-tags"]) {
      expect(html.getAttribute(`data-debate-${name}`)).toBe("off")
    }
  })

  it("scopes its locals so a later top-level const a does not throw", () => {
    // vinext streams `const a='data-vinext-streamed-icon'` as a bare page
    // script after the docs init scripts; a leaked `var a` from the highlight
    // init used to throw Identifier 'a' has already been declared on /docs
    // and /journal, which aborted icon relocation and led React to throw
    // insertBefore into app/error.tsx.
    localStorage.setItem("debate-docs-annotations", "off")
    expect(() => {
      new Function(`${HIGHLIGHT_INIT_SCRIPT}; const a = "data-vinext-streamed-icon"; return a;`)()
    }).not.toThrow()
  })

  it("leaves everything on when nothing is stored", () => {
    for (const name of ["annotations", "highlights"]) html.removeAttribute(`data-debate-${name}`)
    new Function(HIGHLIGHT_INIT_SCRIPT)()
    expect(html.getAttribute("data-debate-annotations")).toBeNull()
    expect(html.getAttribute("data-debate-highlights")).toBeNull()
  })

  describe("old per-kind choices", () => {
    const legacy = ["highlights", "underlines", "short-highlights", "emphasis", "summary-tags"]
    const remount = () => {
      act(() => root.unmount())
      for (const name of ["annotations", ...legacy]) html.removeAttribute(`data-debate-${name}`)
      new Function(HIGHLIGHT_INIT_SCRIPT)()
      root = createRoot(toolbar)
      act(() => root.render(<MarksMenu />))
    }

    it("map to off only when all five were off, and the old keys are removed", () => {
      for (const kind of legacy) localStorage.setItem(`debate-docs-${kind}`, "off")
      remount()
      expect(html.getAttribute("data-debate-highlights")).toBe("off")
      expect(item("Show annotations").getAttribute("aria-checked")).toBe("false")
      expect(localStorage.getItem("debate-docs-annotations")).toBe("off")
      for (const kind of legacy) expect(localStorage.getItem(`debate-docs-${kind}`)).toBeNull()
    })

    it("map to on for a mix of on and off, shown again on every kind", () => {
      localStorage.setItem("debate-docs-highlights", "off")
      localStorage.setItem("debate-docs-underlines", "off")
      localStorage.setItem("debate-docs-short-highlights", "on")
      remount()
      for (const kind of legacy) expect(html.getAttribute(`data-debate-${kind}`)).toBe("on")
      expect(item("Show annotations").getAttribute("aria-checked")).toBe("true")
      expect(localStorage.getItem("debate-docs-annotations")).toBe("on")
      for (const kind of legacy) expect(localStorage.getItem(`debate-docs-${kind}`)).toBeNull()
    })

    it("count a missing key as on, so four off and one unset is on", () => {
      for (const kind of legacy.slice(0, 4)) localStorage.setItem(`debate-docs-${kind}`, "off")
      remount()
      expect(item("Show annotations").getAttribute("aria-checked")).toBe("true")
    })

    it("lose to an already stored Show annotations choice", () => {
      localStorage.setItem("debate-docs-annotations", "off")
      localStorage.setItem("debate-docs-highlights", "on")
      remount()
      expect(item("Show annotations").getAttribute("aria-checked")).toBe("false")
      expect(localStorage.getItem("debate-docs-highlights")).toBeNull()
    })
  })

  it("AI highlight & underline marks the quoted phrases", async () => {
    generate.mockResolvedValue('{"underline":["The plan"],"highlight":["plan"]}')
    click(trigger())
    await act(async () => {
      button("AI highlight").click()
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
    expect(generate).toHaveBeenCalledTimes(1)
    expect(page.querySelector("u.reader-underline")?.textContent).toBe("The plan")
    expect(page.querySelector("u.reader-underline mark.reader-highlight")?.textContent).toBe("plan")
    expect(button("AI marks added")).toBeTruthy()

    click(item("Reset to default highlighting"))
    expect(page.querySelector(".reader-underline, .reader-highlight")).toBeNull()
    expect(page.querySelector("mark.debate-hl")?.textContent).toBe("solves warming")
  })
})

describe("Remove all marks", () => {
  it("switches off the page's own marks, and Reset brings the page's back", () => {
    click(item("Remove all marks"))
    const authored = page.querySelector("mark.debate-hl")!
    expect(authored.classList.contains("debate-hl--no-highlight")).toBe(true)
    expect(authored.classList.contains("debate-hl--no-underline")).toBe(true)
    expect(page.querySelector(".reader-underline, .reader-highlight")).toBeNull()
    expect(button("All marks removed")).toBeTruthy()

    click(trigger())
    click(item("Reset to default highlighting"))
    expect(page.querySelector("mark.debate-hl")!.className).toBe("debate-hl")
  })
})

describe("Minimize unread", () => {
  const css = readFileSync("packages/platform/debate-help-docs/styles/docs.css", "utf8")
  const block = css.slice(css.indexOf(" * Minimize unread"))
  const rules = Array.from(block.matchAll(/\n(html\[data-debate-minimize-unread="on"\][^{]*)\{([^}]*)\}/g)).map((m) => ({
    selector: m[1].replace(/\s+/g, " ").trim(),
    body: m[2].trim(),
  }))
  const shrink = rules.find((rule) => rule.body === "font-size: 8pt;")!
  const restore = rules.find((rule) => rule.body === "font-size: var(--debate-read-size);")!
  const inner = (rule: { selector: string }) => rule.selector.replace('html[data-debate-minimize-unread="on"] ', "")

  it("is an accessible, keyboard-reachable checkbox item that starts off", () => {
    const minimize = item("Minimize unread")
    expect(minimize.tagName).toBe("BUTTON")
    expect(minimize.getAttribute("type")).toBe("button")
    expect(minimize.getAttribute("role")).toBe("menuitemcheckbox")
    expect(minimize.getAttribute("aria-checked")).toBe("false")
    expect(minimize.getAttribute("title")).toMatch(/8pt/)
    expect(html.getAttribute("data-debate-minimize-unread")).not.toBe("on")
  })

  it("switches on and off, keeps the menu open, and remembers it in this browser", () => {
    click(item("Minimize unread"))
    expect(toolbar.querySelector('[role="menu"]')).not.toBeNull()
    expect(html.getAttribute("data-debate-minimize-unread")).toBe("on")
    expect(item("Minimize unread").getAttribute("aria-checked")).toBe("true")
    expect(localStorage.getItem("debate-docs-minimize-unread")).toBe("on")
    click(item("Minimize unread"))
    expect(html.getAttribute("data-debate-minimize-unread")).toBe("off")
    expect(item("Minimize unread").getAttribute("aria-checked")).toBe("false")
    expect(localStorage.getItem("debate-docs-minimize-unread")).toBe("off")
  })

  it("leaves the other switches alone", () => {
    click(item("Minimize unread"))
    for (const name of ["highlights", "underlines", "short-highlights", "emphasis"]) {
      expect(html.getAttribute(`data-debate-${name}`)).toBe("on")
    }
  })

  it("restores a stored \"on\" before paint, and ignores anything else", () => {
    localStorage.setItem("debate-docs-minimize-unread", "on")
    new Function(HIGHLIGHT_INIT_SCRIPT)()
    expect(html.getAttribute("data-debate-minimize-unread")).toBe("on")
    html.removeAttribute("data-debate-minimize-unread")
    localStorage.setItem("debate-docs-minimize-unread", "off")
    new Function(HIGHLIGHT_INIT_SCRIPT)()
    expect(html.hasAttribute("data-debate-minimize-unread")).toBe(false)
  })

  it("reads a stored \"on\" into the menu on mount", () => {
    act(() => root.unmount())
    localStorage.setItem("debate-docs-minimize-unread", "on")
    html.removeAttribute("data-debate-minimize-unread")
    new Function(HIGHLIGHT_INIT_SCRIPT)()
    root = createRoot(toolbar)
    act(() => root.render(<MarksMenu />))
    expect(item("Minimize unread").getAttribute("aria-checked")).toBe("true")
    expect(html.getAttribute("data-debate-minimize-unread")).toBe("on")
  })

  it("stays on while marks are added, and is switched off by Reset and Remove all marks", async () => {
    click(item("Minimize unread"))
    click(item("Highlight"))
    await selectAndRelease(page.querySelector("#p")!.firstChild!, 4, 8)
    expect(page.querySelector("mark.reader-highlight")?.textContent).toBe("plan")
    expect(html.getAttribute("data-debate-minimize-unread")).toBe("on")

    click(item("Reset to default highlighting"))
    expect(html.getAttribute("data-debate-minimize-unread")).toBe("off")
    expect(localStorage.getItem("debate-docs-minimize-unread")).toBe("off")

    click(item("Minimize unread"))
    click(item("Remove all marks"))
    expect(html.getAttribute("data-debate-minimize-unread")).toBe("off")
    expect(item("Minimize unread").getAttribute("aria-checked")).toBe("false")
  })

  it("shrinks unmarked body text to 8pt in CSS, with marks restored to the normal size", () => {
    expect(shrink).toBeTruthy()
    expect(restore).toBeTruthy()
    expect(inner(shrink)).toMatch(/^\.synergy-slayer-doc :is\(p, li/)
    expect(inner(restore)).toBe(
      ".synergy-slayer-doc :is(p, li) :is(u, mark, strong.reader-emphasis):not(.debate-u--no-underline, .debate-elided, .citation-card *)",
    )
    expect(rules.some((rule) => rule.body.includes("--debate-read-size: 0.9rem"))).toBe(true)
    // Not 0.7rem-style card shrinking, and not px: 8pt is the Verbatim convention.
    expect(block).not.toMatch(/font-size:\s*8px/)
  })

  it("never shrinks headings, citation lines, card headers, stats or hover cards", () => {
    const excluded = inner(shrink)
    for (const keep of ["summary *", ".citation-card *", ".debate-card .stats", ".debate-card:has(hr) > p:nth-child(-n + 2)"]) {
      expect(excluded).toContain(keep)
    }
    expect(excluded).not.toMatch(/\bh[1-6]\b/)
  })

  it("restores every kind of mark the tools produce, including auto and undone ones", async () => {
    const restores = (el: Element) => el.matches(inner(restore))
    expect(restores(page.querySelector("mark.debate-hl")!)).toBe(true)
    for (const [label, selector] of [
      ["Underline", "u.reader-underline"],
      ["Highlight", "mark.reader-highlight"],
      ["Lowlight", "mark.reader-highlight-short"],
      ["Emphasize words", "strong.reader-emphasis"],
    ] as const) {
      click(item(label))
      await selectAndRelease(page.querySelector("#p")!.firstChild!, 4, 8)
      const made = page.querySelector(selector)!
      expect(restores(made)).toBe(true)
      click(item(label))
      click(item("Undo mark"))
      expect(page.querySelector(selector)).toBeNull()
      click(item("Redo mark"))
      expect(restores(page.querySelector(selector)!)).toBe(true)
      click(item("Undo mark"))
    }
    const unmarked = document.createElement("u")
    unmarked.className = "debate-u--no-underline"
    page.querySelector("#p")!.append(unmarked)
    expect(restores(unmarked)).toBe(false)
  })
})

describe("Auto modes in the Marks menu", () => {
  it("does nothing to a selection while off", async () => {
    await selectAndRelease(page.querySelector("#p")!.firstChild!, 4, 8)
    expect(page.querySelector(".reader-highlight")).toBeNull()
  })

  it("highlights a selection at once, and unhighlights it when selected again", async () => {
    click(item("Highlight"))
    expect(item("Highlight").getAttribute("aria-checked")).toBe("true")
    expect(html.getAttribute("data-debate-auto-highlight")).toBe("on")
    expect(trigger().textContent).toContain("Highlight")

    await selectAndRelease(page.querySelector("#p")!.firstChild!, 4, 8)
    expect(page.querySelector("mark.reader-highlight")?.textContent).toBe("plan")
    expect(window.getSelection()!.isCollapsed).toBe(true)

    await selectAndRelease(page.querySelector("mark.reader-highlight")!.firstChild!, 0, 4)
    expect(page.querySelector("mark.reader-highlight")).toBeNull()
    expect(page.textContent).toBe("The plan solves warming now.")
  })

  it("takes the underline off an authored mark but keeps its highlight", async () => {
    click(item("Underline"))
    await selectAndRelease(page.querySelector("mark.debate-hl")!.firstChild!, 0, 6)
    const off = page.querySelector("mark.debate-hl--no-underline")
    expect(off?.textContent).toBe("solves")
    expect(off?.classList.contains("debate-hl--no-highlight")).toBe(false)
  })

  it("turning a mode on shows annotations again", () => {
    click(item("Show annotations"))
    expect(html.getAttribute("data-debate-highlights")).toBe("off")
    click(item("Highlight"))
    expect(html.getAttribute("data-debate-annotations")).toBe("on")
    expect(html.getAttribute("data-debate-highlights")).toBe("on")
    expect(item("Show annotations").getAttribute("aria-checked")).toBe("true")
  })

  it("long and short auto highlighting are either-or, long by default", () => {
    click(item("Highlight"))
    click(item("Lowlight"))
    expect(html.getAttribute("data-debate-auto-short-highlight")).toBe("on")
    expect(html.getAttribute("data-debate-auto-highlight")).toBe("off")
    click(item("Underline"))
    expect(html.getAttribute("data-debate-auto-underline")).toBe("on")
    expect(html.getAttribute("data-debate-auto-short-highlight")).toBe("on")
  })

  it("emphasizes a selection with a bold box, and Reset drops it", async () => {
    click(item("Emphasize words"))
    expect(html.getAttribute("data-debate-auto-emphasis")).toBe("on")
    await selectAndRelease(page.querySelector("#p")!.firstChild!, 4, 8)
    expect(page.querySelector("strong.reader-emphasis")?.textContent).toBe("plan")
    click(item("Reset to default highlighting"))
    expect(page.querySelector(".reader-emphasis")).toBeNull()
    expect(page.textContent).toBe("The plan solves warming now.")
  })

  it("short-highlights a selection over the page's highlight, and Reset drops it", async () => {
    click(item("Lowlight"))
    await selectAndRelease(page.querySelector("mark.debate-hl")!.firstChild!, 0, 6)
    expect(page.querySelector("mark.debate-hl mark.reader-highlight-short")?.textContent).toBe("solves")
    click(item("Reset to default highlighting"))
    expect(page.querySelector(".reader-highlight-short")).toBeNull()
    expect(page.querySelector("mark.debate-hl")?.textContent).toBe("solves warming")
  })
})

describe("Undo mark", () => {
  const ORIGINAL = '<p id="p">The plan <mark class="debate-hl">solves warming</mark> now.</p>'
  const ctrlZ = (init: KeyboardEventInit = {}) =>
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true, ...init }))
    })

  it("is disabled until a mark changes, then undoes and redoes it from the menu", async () => {
    click(trigger())
    expect(item("Undo mark").hasAttribute("disabled")).toBe(true)
    expect(item("Redo mark").hasAttribute("disabled")).toBe(true)
    click(item("Emphasize words"))
    await selectAndRelease(page.querySelector("#p")!.firstChild!, 4, 8)
    expect(page.querySelector("strong.reader-emphasis")?.textContent).toBe("plan")

    click(item("Undo mark"))
    expect(page.innerHTML).toBe(ORIGINAL)
    expect(item("Redo mark").hasAttribute("disabled")).toBe(false)
    click(item("Redo mark"))
    expect(page.querySelector("strong.reader-emphasis")?.textContent).toBe("plan")
  })

  it("undoes Remove all marks and Reset with Ctrl+Z, and redoes with Ctrl+Shift+Z or Ctrl+Y", () => {
    click(item("Remove all marks"))
    expect(page.querySelector("mark.debate-hl")?.classList.contains("debate-hl--no-highlight")).toBe(true)
    ctrlZ()
    expect(page.innerHTML).toBe(ORIGINAL)
    ctrlZ({ shiftKey: true })
    expect(page.querySelector("mark.debate-hl")?.classList.contains("debate-hl--no-highlight")).toBe(true)
    ctrlZ()
    ctrlZ({ key: "y" })
    expect(page.querySelector("mark.debate-hl")?.classList.contains("debate-hl--no-highlight")).toBe(true)
    ctrlZ({ key: "z", ctrlKey: false, metaKey: true })
    expect(page.innerHTML).toBe(ORIGINAL)
  })

  it("leaves Ctrl+Z to text fields", () => {
    click(item("Remove all marks"))
    const input = document.createElement("input")
    document.body.append(input)
    const event = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true })
    act(() => {
      input.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(false)
    expect(page.querySelector("mark.debate-hl")?.classList.contains("debate-hl--no-highlight")).toBe(true)
  })

  it("keeps at least the last 30 changes", async () => {
    click(item("Highlight"))
    const text = () => page.querySelector("#p")!
    for (let i = 0; i < 35; i++) {
      const walker = document.createTreeWalker(text(), NodeFilter.SHOW_TEXT)
      const node = walker.nextNode() as Text
      await selectAndRelease(node, 0, 1)
    }
    let undone = 0
    while (document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true })) === false) undone++
    expect(undone).toBeGreaterThanOrEqual(30)
  })
})

describe("Summary tag", () => {
  const MARKED =
    '<p id="p">The plan <mark class="reader-highlight">solves warming</mark> and <mark class="reader-highlight-short">saves</mark> money <mark class="debate-hl">for everyone</mark>.</p>'
  const card = () => document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Summary tag"]')
  const field = () => card()!.querySelector<HTMLTextAreaElement>("textarea")!
  const cardButton = (label: string) =>
    Array.from(card()!.querySelectorAll("button")).find((b) => b.textContent?.trim() === label)!
  const type = (value: string) =>
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!
      setter.call(field(), value)
      field().dispatchEvent(new Event("input", { bubbles: true }))
    })
  const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  const marks = () => Array.from(page.querySelectorAll<HTMLElement>("mark"))
  const ctrlZ = (init: KeyboardEventInit = {}) =>
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true, ...init }))
    })

  beforeEach(() => {
    page.innerHTML = MARKED
    click(item("Summary tag"))
  })

  it("turns on as a mode of its own, put away by the auto modes and vice versa", () => {
    expect(item("Summary tag").getAttribute("aria-checked")).toBe("true")
    expect(html.getAttribute("data-debate-auto-summary-tag")).toBe("on")
    expect(trigger().textContent).toContain("Summary tag")
    click(item("Highlight"))
    expect(html.getAttribute("data-debate-auto-summary-tag")).toBe("off")
    click(item("Summary tag"))
    expect(html.getAttribute("data-debate-auto-highlight")).toBe("off")
    expect(html.getAttribute("data-debate-auto-summary-tag")).toBe("on")
  })

  it("asks the AI for a summary of the selected highlight, shows it loading, then fills it in to edit and save", async () => {
    let answer!: (text: string) => void
    generate.mockReturnValue(new Promise<string>((resolve) => (answer = resolve)))
    await selectAndRelease(marks()[0].firstChild!, 0, 6)
    expect(card()).toBeTruthy()
    expect(card()!.textContent).toContain("Suggesting a summary")
    expect(generate).toHaveBeenCalledTimes(1)
    expect(generate.mock.calls[0][0].prompt).toContain("solves warming")
    expect(page.querySelector("[data-summary-tag]")).toBeNull()

    await act(async () => answer('"Summary: Cuts warming."'))
    expect(field().value).toBe("Cuts warming.")
    expect(card()!.textContent).not.toContain("Suggesting a summary")

    type("Cuts warming a lot")
    click(cardButton("Save"))
    expect(card()).toBeNull()
    expect(marks()[0].getAttribute("data-summary-tag")).toBe("Cuts warming a lot")
    expect(marks()[0].hasAttribute("data-summary-end")).toBe(true)
    expect(marks()[0].title).toBe("Cuts warming a lot")
    expect(page.querySelector("#p")!.getAttribute("data-summary-block")).toBe("Summary tag: Cuts warming a lot")
    expect(page.textContent).toBe("The plan solves warming and saves money for everyone.")
  })

  it("uses every highlight a selection spans: long, short and the page's own", async () => {
    generate.mockResolvedValue("The whole argument")
    const p = page.querySelector("#p")!
    await selectAndRelease(p.firstChild!, 0, 0)
    const range = document.createRange()
    range.setStart(p.firstChild!, 0)
    range.setEnd(p.lastChild!, 1)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }))
    await flush()
    expect(generate.mock.calls[0][0].prompt).toContain("solves warming … saves … for everyone")
    click(cardButton("Save"))
    expect(marks().map((m) => m.getAttribute("data-summary-tag"))).toEqual(Array(3).fill("The whole argument"))
    expect(new Set(marks().map((m) => m.getAttribute("data-summary-group"))).size).toBe(1)
    expect(marks().map((m) => m.hasAttribute("data-summary-end"))).toEqual([false, false, true])
  })

  it("falls back to typing when the AI fails, and can try again", async () => {
    generate.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce("Second try")
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await selectAndRelease(marks()[0].firstChild!, 0, 6)
    await flush()
    expect(card()!.querySelector('[role="alert"]')?.textContent).toContain("Couldn't get a suggested summary")
    type("Mine")
    click(cardButton("Save"))
    expect(marks()[0].getAttribute("data-summary-tag")).toBe("Mine")

    page.innerHTML = MARKED
    await selectAndRelease(marks()[1].firstChild!, 0, 3)
    await flush()
    expect(field().value).toBe("Second try")
    warn.mockRestore()
  })

  it("says to sign in when the endpoint wants it, and keeps what was typed over a late suggestion", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    generate.mockRejectedValueOnce(Object.assign(new Error("401"), { name: "SignInRequiredError" }))
    await selectAndRelease(marks()[0].firstChild!, 0, 6)
    await flush()
    expect(card()!.textContent).toContain("Sign in to get a suggested summary")
    expect(field().value).toBe("")

    let late!: (text: string) => void
    generate.mockReturnValueOnce(new Promise<string>((resolve) => (late = resolve)))
    click(cardButton("Suggest"))
    type("My words")
    await act(async () => late("AI words"))
    expect(field().value).toBe("My words")
    click(cardButton("Use the suggestion"))
    expect(field().value).toBe("AI words")
    warn.mockRestore()
  })

  it("won't save an empty summary, and Cancel and Escape save nothing", async () => {
    generate.mockResolvedValue("")
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await selectAndRelease(marks()[0].firstChild!, 0, 6)
    await flush()
    expect(cardButton("Save").hasAttribute("disabled")).toBe(true)
    click(cardButton("Cancel"))
    expect(card()).toBeNull()
    await selectAndRelease(marks()[0].firstChild!, 0, 6)
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
    })
    expect(card()).toBeNull()
    expect(page.querySelector("[data-summary-tag]")).toBeNull()
    warn.mockRestore()
  })

  it("tells the reader when the selection holds no highlight", async () => {
    await selectAndRelease(page.querySelector("#p")!.firstChild!, 0, 3)
    expect(card()!.textContent).toContain("Select some highlighted text")
    expect(generate).not.toHaveBeenCalled()
    expect(card()!.querySelector("textarea")).toBeNull()
  })

  it("opens a tag on click to edit or delete it, and Undo mark / Redo mark take saves and removals back", async () => {
    generate.mockResolvedValue("First")
    await selectAndRelease(marks()[0].firstChild!, 0, 6)
    await flush()
    click(cardButton("Save"))
    const tagged = () => marks()[0].getAttribute("data-summary-tag")
    expect(tagged()).toBe("First")

    click(item("Undo mark"))
    expect(tagged()).toBeNull()
    expect(marks()[0].hasAttribute("data-summary-end")).toBe(false)
    expect(page.querySelector("[data-summary-block]")).toBeNull()
    click(item("Redo mark"))
    expect(tagged()).toBe("First")
    expect(page.querySelector("#p")!.hasAttribute("data-summary-block")).toBe(true)

    window.getSelection()!.removeAllRanges()
    act(() => marks()[0].firstChild!.parentElement!.click())
    expect(field().value).toBe("First")
    expect(generate).toHaveBeenCalledTimes(1)
    type("Edited")
    click(cardButton("Save"))
    expect(tagged()).toBe("Edited")
    ctrlZ()
    expect(tagged()).toBe("First")
    ctrlZ({ shiftKey: true })
    expect(tagged()).toBe("Edited")

    act(() => marks()[0].click())
    click(cardButton("Remove"))
    expect(page.querySelector("[data-summary-tag], [data-summary-end], [data-summary-block]")).toBeNull()
    ctrlZ()
    expect(tagged()).toBe("Edited")
  })

  it("leaves clicks alone when annotations are switched off, and Remove all marks clears them", async () => {
    generate.mockResolvedValue("First")
    await selectAndRelease(marks()[0].firstChild!, 0, 6)
    await flush()
    click(cardButton("Save"))
    click(item("Show annotations"))
    expect(html.getAttribute("data-debate-summary-tags")).toBe("off")
    act(() => marks()[0].click())
    expect(card()).toBeNull()
    click(item("Show annotations"))
    click(item("Remove all marks"))
    expect(page.querySelector("[data-summary-tag]")).toBeNull()
  })

  it("shows the tag styling in the stylesheet, keyed to the Show switch", () => {
    const css = readFileSync("packages/platform/debate-help-docs/styles/docs.css", "utf8")
    expect(css).toContain('html:not([data-debate-summary-tags="off"]) .synergy-slayer-doc [data-summary-block]::before')
    expect(css).not.toContain('content: "Tag"')
    expect(css).toContain('html[data-debate-auto-summary-tag="on"] .synergy-slayer-doc ::selection')
  })
})

describe("Auto highlight swoosh", () => {
  it("plays when the pen cursor first appears", () => {
    click(item("Highlight"))
    expect(swoosh).toHaveBeenCalledTimes(1)
  })

  it("stays quiet when the pen is already there, when turning a mode off, and for the pencil", () => {
    click(item("Highlight"))
    swoosh.mockClear()
    click(item("Lowlight"))
    click(item("Lowlight"))
    expect(swoosh).not.toHaveBeenCalled()
    click(item("Emphasize words"))
    expect(swoosh).not.toHaveBeenCalled()
    click(item("Emphasize words"))
    click(item("Underline"))
    expect(swoosh).not.toHaveBeenCalled()
  })

  it("plays again after the pen was put away", () => {
    click(item("Highlight"))
    click(item("Highlight"))
    click(item("Highlight"))
    expect(swoosh).toHaveBeenCalledTimes(2)
  })

  it("stays quiet on mount with an auto mode already on", () => {
    html.setAttribute("data-debate-auto-highlight", "on")
    act(() => root.render(<MarksMenu key="again" />))
    expect(swoosh).not.toHaveBeenCalled()
  })
})

describe("playAutoHighlightSwoosh", () => {
  const originalAudio = globalThis.Audio
  afterEach(() => {
    globalThis.Audio = originalAudio
  })

  it("rewinds and plays one shared, quieter-than-full-volume clip, and survives a blocked play", async () => {
    const { playAutoHighlightSwoosh } = await vi.importActual<
      typeof import("../../../../packages/platform/debate-help-docs/components/guides/auto-highlight-swoosh")
    >("../../../../packages/platform/debate-help-docs/components/guides/auto-highlight-swoosh")
    const play = vi.fn().mockReturnValueOnce(Promise.reject(new Error("blocked"))).mockReturnValue(Promise.resolve())
    const made: { src: string; currentTime: number; volume: number }[] = []
    globalThis.Audio = vi.fn(function (this: object, src: string) {
      Object.assign(this, { src, currentTime: 9, volume: 1, play })
      made.push(this as (typeof made)[number])
    }) as unknown as typeof Audio
    playAutoHighlightSwoosh()
    playAutoHighlightSwoosh()
    await Promise.resolve()
    expect(made).toHaveLength(1)
    expect(made[0].src).toMatch(/^data:audio\/mpeg;base64,/)
    expect(made[0].volume).toBeLessThan(1)
    expect(made[0].currentTime).toBe(0)
    expect(play).toHaveBeenCalledTimes(2)
  })

  it("does nothing without audio support", async () => {
    const { playAutoHighlightSwoosh } = await vi.importActual<
      typeof import("../../../../packages/platform/debate-help-docs/components/guides/auto-highlight-swoosh")
    >("../../../../packages/platform/debate-help-docs/components/guides/auto-highlight-swoosh")
    // @ts-expect-error simulating a runtime without Audio
    delete globalThis.Audio
    expect(() => playAutoHighlightSwoosh()).not.toThrow()
  })
})

describe("Auto mode cursors", () => {
  const frame = () => html.getAttribute("data-debate-auto-frame")
  const cursor = () => html.getAttribute("data-debate-auto-cursor")

  afterEach(() => vi.useRealTimers())

  it("is a pen for auto highlight and lowlight, animated at the .ani's rate", () => {
    vi.useFakeTimers()
    expect(cursor()).toBeNull()
    click(item("Highlight"))
    expect([cursor(), frame()]).toEqual(["pen", "0"])
    act(() => vi.advanceTimersByTime(67))
    expect(frame()).toBe("1")
    act(() => vi.advanceTimersByTime(67 * 3))
    expect(frame()).toBe("0")
    click(item("Lowlight"))
    expect(cursor()).toBe("pen")
    click(item("Lowlight"))
    expect([cursor(), frame()]).toEqual([null, null])
    act(() => vi.advanceTimersByTime(500))
    expect(frame()).toBeNull()
  })

  it("is a pencil for auto underline, which wins over the pen and keeps the file's frame lengths", () => {
    vi.useFakeTimers()
    click(item("Underline"))
    expect([cursor(), frame()]).toEqual(["pencil", "0"])
    act(() => vi.advanceTimersByTime(50))
    expect(frame()).toBe("1")
    act(() => vi.advanceTimersByTime(50 * 8))
    expect(frame()).toBe("9")
    act(() => vi.advanceTimersByTime(99))
    expect(frame()).toBe("9")
    act(() => vi.advanceTimersByTime(1))
    expect(frame()).toBe("10")
    click(item("Highlight"))
    expect(cursor()).toBe("pencil")
    click(item("Underline"))
    expect(cursor()).toBe("pen")
    click(item("Highlight"))
    expect(cursor()).toBeNull()
  })

  it("auto emphasize alone keeps the normal cursor, and unmounting clears it", () => {
    click(item("Emphasize words"))
    expect(cursor()).toBeNull()
    click(item("Underline"))
    expect(cursor()).toBe("pencil")
    act(() => root.unmount())
    expect(cursor()).toBeNull()
    root = createRoot(toolbar)
  })

  it("has every frame of both .ani files inlined, as 32x32 cursors with the tip as hotspot", () => {
    const css = readFileSync("packages/platform/debate-help-docs/styles/docs.css", "utf8")
    const frames = new Map<string, Buffer>()
    for (const m of css.matchAll(/((?:html\[data-debate-auto-cursor="(\w+)"\]\[data-debate-auto-frame="(\d+)"\] \.synergy-slayer-doc,?\s*)+)\{\s*cursor: url\("data:image\/x-icon;base64,([^"]+)"\) 0 0, text;/g)) {
      for (const sel of m[1].matchAll(/cursor="(\w+)"\]\[data-debate-auto-frame="(\d+)"/g))
        frames.set(`${sel[1]}-${sel[2]}`, Buffer.from(m[4], "base64"))
    }
    expect([...frames.keys()].filter((k) => k.startsWith("pen-")).length).toBe(4)
    expect([...frames.keys()].filter((k) => k.startsWith("pencil-")).length).toBe(12)
    for (const cur of frames.values()) {
      expect([cur.readUInt16LE(2), cur.readUInt16LE(4), cur[6], cur[7], cur.readUInt16LE(10), cur.readUInt16LE(12)]).toEqual([2, 1, 32, 32, 0, 0])
    }
  })
})

describe("Marks reading hotkeys", () => {
  const key = (init: KeyboardEventInit) =>
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }))
    })

  it("lists the shortcut next to each auto mode, Minimize, AI, Reset and Remove", () => {
    click(trigger())
    expect(item("Underline").querySelector("kbd")?.textContent).toBe("Alt Shift U")
    expect(item("Highlight").querySelector("kbd")?.textContent).toBe("Alt Shift H")
    expect(item("Lowlight").querySelector("kbd")?.textContent).toBe("Alt Shift S")
    expect(item("Emphasize words").querySelector("kbd")?.textContent).toBe("Alt Shift E")
    expect(item("Minimize unread").querySelector("kbd")?.textContent).toBe("Ctrl/⌘ 8")
    expect(item("AI highlight & underline").querySelector("kbd")?.textContent).toBe("Alt Shift G")
    expect(item("Reset to default highlighting").querySelector("kbd")?.textContent).toBe("Alt Shift D")
    expect(item("Remove all marks").querySelector("kbd")?.textContent).toBe("Alt Shift Backspace")
    expect(trigger().getAttribute("title")).toContain("Alt Shift M")
  })

  it("toggles Underline with Alt+Shift+U and opens the menu with Alt+Shift+M", () => {
    expect(html.getAttribute("data-debate-auto-underline")).not.toBe("on")
    key({ key: "u", altKey: true, shiftKey: true })
    expect(html.getAttribute("data-debate-auto-underline")).toBe("on")
    expect(trigger().textContent).toContain("Underline")
    key({ key: "u", altKey: true, shiftKey: true })
    expect(html.getAttribute("data-debate-auto-underline")).not.toBe("on")

    expect(toolbar.querySelector('[role="menu"]')).toBeNull()
    key({ key: "m", altKey: true, shiftKey: true })
    expect(toolbar.querySelector('[role="menu"]')).not.toBeNull()
    key({ key: "m", altKey: true, shiftKey: true })
    expect(toolbar.querySelector('[role="menu"]')).toBeNull()
  })

  it("toggles Minimize unread with Ctrl+8 and ignores the chord while typing", () => {
    key({ key: "8", ctrlKey: true })
    expect(html.getAttribute("data-debate-minimize-unread")).toBe("on")
    key({ key: "8", ctrlKey: true })
    expect(html.getAttribute("data-debate-minimize-unread")).not.toBe("on")

    const field = document.createElement("input")
    document.body.append(field)
    const event = new KeyboardEvent("keydown", { key: "8", ctrlKey: true, bubbles: true, cancelable: true })
    act(() => {
      field.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(false)
    expect(html.getAttribute("data-debate-minimize-unread")).not.toBe("on")
    field.remove()
  })

  it("removes every mark with Alt+Shift+Backspace", () => {
    expect(page.querySelector("mark.debate-hl")?.classList.contains("debate-hl--no-highlight")).toBe(false)
    key({ key: "Backspace", altKey: true, shiftKey: true })
    expect(page.querySelector("mark.debate-hl")?.classList.contains("debate-hl--no-highlight")).toBe(true)
    expect(trigger().textContent).toContain("All marks removed")
  })
})
