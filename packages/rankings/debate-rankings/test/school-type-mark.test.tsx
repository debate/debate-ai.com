// @vitest-environment jsdom
/**
 * @fileoverview The public / private school mark and the website globe link:
 * which icon and color each type gets (shown on the profile header, opt-in on team labels), the tooltip wording for schools and
 * colleges, and that unknown schools get nothing.
 */

import { afterEach, describe, expect, it } from "vite-plus/test"
import { act } from "react"
import { SchoolTypeBadge, SchoolTypeMark, looksLikeCollege, schoolTypeLabel } from "../src/leaderboard/SchoolTypeMark"
import { SchoolWebsiteLink } from "../src/leaderboard/SchoolWebsiteLink"
import { TeamLabel } from "../src/leaderboard/team-label/TeamLabel"
import { mount, type Mounted } from "./helpers/mount"

;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let view: Mounted | null = null
afterEach(async () => {
  await view?.unmount()
  view = null
  document.body.innerHTML = ""
})

const mark = (root: ParentNode) => root.querySelector<HTMLElement>("[data-school-type-mark]")

describe("schoolTypeLabel / looksLikeCollege", () => {
  it("words the tooltip for schools and colleges", () => {
    expect(schoolTypeLabel("Public")).toBe("Public school")
    expect(schoolTypeLabel("Private", false)).toBe("Private school")
    expect(schoolTypeLabel("Private", true)).toBe("Private college")
  })

  it("reads college names but not a college prep school", () => {
    expect(looksLikeCollege("Boston University")).toBe(true)
    expect(looksLikeCollege("Boston College")).toBe(true)
    expect(looksLikeCollege("Bellarmine College Prep")).toBe(false)
    expect(looksLikeCollege("Harker")).toBe(false)
  })
})

describe("SchoolTypeBadge", () => {
  it("draws a blue landmark for a public school and an amber lock for a private one", async () => {
    view = await mount(
      <>
        <SchoolTypeBadge type="Public" />
        <SchoolTypeBadge type="Private" />
      </>,
    )
    const [pub, priv] = [...view.container.querySelectorAll<HTMLElement>("[data-school-type-mark]")]
    expect(pub.getAttribute("data-school-type-mark")).toBe("public")
    expect(pub.getAttribute("aria-label")).toBe("Public school")
    expect(pub.className).toContain("text-sky-600")
    expect(pub.className).toContain("dark:text-sky-400")
    expect(pub.querySelector("svg")?.getAttribute("class")).toContain("lucide-landmark")
    expect(priv.getAttribute("aria-label")).toBe("Private school")
    expect(priv.className).toContain("text-amber-600")
    expect(priv.className).toContain("dark:text-amber-400")
    expect(priv.querySelector("svg")?.getAttribute("class")).toContain("lucide-lock")
    expect(pub.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true")
  })

  it("prints the type and becomes a tab stop when asked", async () => {
    view = await mount(<SchoolTypeBadge type="Private" college label focusable />)
    const el = mark(view.container)!
    expect(el.textContent).toBe("Private")
    expect(el.tabIndex).toBe(0)
    expect(el.getAttribute("aria-label")).toBe("Private college")
  })

  it("is not a tab stop in lists, and uses light-surface colors on the team pill", async () => {
    view = await mount(<SchoolTypeBadge type="Public" onLight />)
    const el = mark(view.container)!
    expect(el.hasAttribute("tabindex")).toBe(false)
    expect(el.className).toContain("text-sky-600")
    expect(el.className).not.toContain("dark:text-sky-400")
  })

  it("shows its tooltip on focus", async () => {
    view = await mount(<SchoolTypeBadge type="Public" college focusable />)
    await act(async () => {
      mark(view!.container)!.focus()
    })
    expect(document.body.textContent).toContain("Public college")
  })
})

describe("SchoolTypeMark", () => {
  it("marks a school whose type is on record", async () => {
    view = await mount(<SchoolTypeMark school="Greenhill" />)
    expect(mark(view.container)?.getAttribute("data-school-type-mark")).toBe("private")
    expect(mark(view.container)?.getAttribute("aria-label")).toBe("Private school")
  })

  it("words a college by its name, or as told", async () => {
    view = await mount(<SchoolTypeMark school="Kansas" college />)
    expect(mark(view.container)?.getAttribute("aria-label")).toBe("Public college")
    await view.rerender(<SchoolTypeMark school="Kansas" college={false} />)
    expect(mark(view.container)?.getAttribute("aria-label")).toBe("Public school")
  })

  it("draws nothing for an unknown or missing school", async () => {
    view = await mount(<SchoolTypeMark school="Nowhere Academy" />)
    expect(view.container.innerHTML).toBe("")
    await view.rerender(<SchoolTypeMark school={null} />)
    expect(view.container.innerHTML).toBe("")
  })
})

describe("TeamLabel", () => {
  it("leaves the mark off by default, keeping the logo and the name for screen readers", async () => {
    view = await mount(<TeamLabel school="Harker" debaters="Le & Luo" schoolHref="/@harker" />)
    const link = view.container.querySelector('a[href="/@harker"]')!
    expect(link.querySelector("img, svg:not([aria-hidden='true'])")).not.toBeNull()
    expect(mark(view.container)).toBeNull()
    expect(link.textContent).toBe("Harker")
  })

  it("puts the mark beside the school's logo when schoolType is on", async () => {
    view = await mount(<TeamLabel school="Harker" debaters="Le & Luo" schoolHref="/@harker" schoolType />)
    const link = view.container.querySelector('a[href="/@harker"]')!
    expect(mark(link)?.getAttribute("aria-label")).toBe("Private school")
    expect(link.textContent).toBe("Harker")
  })

  it("leaves the mark out when schoolType is explicitly off", async () => {
    view = await mount(<TeamLabel school="Harker" debaters="Le & Luo" schoolHref="/@harker" schoolType={false} />)
    expect(mark(view.container)).toBeNull()
  })

  it("draws no mark when the school's type is unknown", async () => {
    view = await mount(<TeamLabel school="Nowhere Academy" debaters="LL" schoolType />)
    expect(mark(view.container)).toBeNull()
  })
})

describe("SchoolWebsiteLink", () => {
  it("is a globe link that opens the school's site in a new tab", async () => {
    view = await mount(<SchoolWebsiteLink school="Montgomery Bell" url="https://montgomerybell.edu" />)
    const a = view.container.querySelector<HTMLAnchorElement>("a[data-school-website]")!
    expect(a.href).toBe("https://montgomerybell.edu/")
    expect(a.target).toBe("_blank")
    expect(a.rel).toBe("noopener noreferrer")
    expect(a.getAttribute("aria-label")).toBe("Visit Montgomery Bell website (montgomerybell.edu)")
    expect(a.querySelector("svg")?.getAttribute("class")).toContain("lucide-globe")
    expect(a.textContent).toBe("montgomerybell.edu")
  })

  it("can be just the icon", async () => {
    view = await mount(<SchoolWebsiteLink school="Montgomery Bell" url="https://www.montgomerybell.edu/" iconOnly />)
    const a = view.container.querySelector("a")!
    expect(a.textContent).toBe("")
    expect(a.getAttribute("aria-label")).toBe("Visit Montgomery Bell website (montgomerybell.edu)")
  })

  it("shows its tooltip on focus", async () => {
    view = await mount(<SchoolWebsiteLink school="Greenhill" url="https://greenhill.org" iconOnly />)
    await act(async () => {
      view!.container.querySelector("a")!.focus()
    })
    expect(document.body.textContent).toContain("Visit Greenhill website (greenhill.org)")
  })

  it("renders nothing without a website", async () => {
    view = await mount(<SchoolWebsiteLink school="Bellaire" url={null} />)
    expect(view.container.innerHTML).toBe("")
  })
})
