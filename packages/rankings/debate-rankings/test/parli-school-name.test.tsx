// @vitest-environment jsdom
/**
 * @fileoverview Parli school marks: a wordmark in place of the name when one
 * exists, the current name when it does not, and the name while logos are off.
 */

import { afterEach, describe, expect, it } from "vite-plus/test"
import { ParliSchoolName } from "../src/leaderboard/ParliSchoolName"
import { setSchoolArtSetting } from "../src/leaderboard/lib/school-art-settings"
import { mount, type Mounted } from "./helpers/mount"

let view: Mounted | null = null
afterEach(async () => {
  await view?.unmount()
  view = null
  localStorage.clear()
})

describe("ParliSchoolName", () => {
  it("prints a high school wordmark and keeps the name for screen readers", async () => {
    view = await mount(<ParliSchoolName school="Nueva" />)
    expect(view.container.querySelector("img")?.getAttribute("src")).toMatch(/nueva/)
    expect(view.container.querySelector(".sr-only")?.textContent).toBe("Nueva")
    expect(view.container.querySelector("img")?.getAttribute("src")).not.toMatch(/uc-berkeley/)
  })

  it("uses Berkeley High's wordmark for NPDL Berkeley, not Cal's", async () => {
    view = await mount(<ParliSchoolName school="Berkeley" />)
    expect(view.container.querySelector("img")?.getAttribute("src")).toMatch(/high-schools\/berkeley/)
    expect(view.container.querySelector("img")?.getAttribute("src")).not.toMatch(/uc-berkeley/)
  })

  it("prints the school name when there is no high school wordmark", async () => {
    view = await mount(<ParliSchoolName school="Menlo-Atherton" variant="cell" />)
    expect(view.container.querySelector("img")).toBeNull()
    expect(view.container.textContent).toBe("Menlo-Atherton")
  })

  it("prints a college wordmark and never a high school png", async () => {
    view = await mount(<ParliSchoolName school="UC Berkeley" level="college" variant="cell" />)
    expect(view.container.querySelector("img")?.getAttribute("src")).toMatch(/uc-berkeley/)
    await view.rerender(<ParliSchoolName school="Loyola" level="college" variant="cell" />)
    expect(view.container.querySelector("img")).toBeNull()
    expect(view.container.textContent).toBe("Loyola")
  })

  it("keeps the current name while school logos are off", async () => {
    setSchoolArtSetting("logos", false)
    view = await mount(<ParliSchoolName school="Nueva" variant="row" />)
    expect(view.container.querySelector("img")).toBeNull()
    expect(view.container.textContent).toBe("Nueva")
  })
})
