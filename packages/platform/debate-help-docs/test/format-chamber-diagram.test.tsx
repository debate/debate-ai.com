/** @vitest-environment jsdom */
/**
 * @fileoverview The chamber diagram steps through speeches, zooms a speaker
 * card, and returns to the full view on Escape.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it } from "vite-plus/test"

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import { FormatChamberDiagram } from "../components/guides/format-chamber-diagram"

let root: Root | null = null
let container: HTMLElement | null = null

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  root = null
  container = null
})

async function render(format: string) {
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root!.render(<FormatChamberDiagram format={format} />))
  return container
}

describe("FormatChamberDiagram", () => {
  it("walks World Schools speeches and zooms a speaker card", async () => {
    const view = await render("world-schools")
    expect(view.textContent).toContain("Full Chamber View")
    expect(view.textContent).toContain("Proposition")
    expect(view.textContent).toContain("Opposition")
    expect(view.textContent).toContain("Reply order reverses")
    expect(view.textContent).toContain("Proposition Reply")
    expect(view.textContent).toContain("Opposition Reply")

    const next = [...view.querySelectorAll("button")].find((button) => button.textContent?.includes("Next"))
    await act(async () => next?.click())
    const firstOpp = [...view.querySelectorAll("button")].find((button) => button.textContent?.includes("1st Opp"))
    expect(firstOpp?.className).toMatch(/border-primary/)

    const speaker = [...view.querySelectorAll("button")].find((button) => button.textContent?.includes("First Proposition"))
    await act(async () => speaker?.click())
    expect(view.querySelector("[data-chamber-zoom='p1']")).not.toBeNull()
    expect(view.textContent).toContain("Define the motion")
    expect(view.textContent).toContain("minutes 1 and 7")

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    })
    expect(view.querySelector("[data-chamber-zoom='p1']")).toBeNull()
    expect(view.textContent).toContain("Full Chamber View")
  })

  it("renders a British Parliamentary chamber distinct from World Schools", async () => {
    const view = await render("british-parliamentary")
    expect(view.getAttribute("data-format-chamber") ?? view.querySelector("[data-format-chamber]")?.getAttribute("data-format-chamber")).toBe(
      "british-parliamentary",
    )
    expect(view.textContent).toContain("Opening Government")
    expect(view.textContent).toContain("Closing Opposition")
    expect(view.textContent).not.toContain("Reply order reverses")
    expect(view.textContent).toContain("Prime Minister")
  })

  it("lists every Policy speech, including rebuttals", async () => {
    const view = await render("policy")
    expect(view.textContent).toContain("1NR")
    expect(view.textContent).toContain("1AR")
    expect(view.textContent).toContain("2NR")
    expect(view.textContent).toContain("2AR")
  })
})
