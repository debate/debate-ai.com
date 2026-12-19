// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"
import { OrbitalLoader } from "../../src/ui/loaders/OrbitalLoader"
import { installDomShims, mount } from "../helpers/dom"
import { LOADING_ANIMATIONS } from "../../src/ui/loaders/loading-animations"

describe("OrbitalLoader center icon", () => {
  it("lists the seventeen grab-url loaders", () => {
    expect(LOADING_ANIMATIONS).toHaveLength(17)
  })

  it("draws nothing in the middle by default", () => {
    expect(renderToStaticMarkup(<OrbitalLoader />)).not.toContain("orbital-center-icon")
    const view = mount(<OrbitalLoader />)
    expect(view.container.querySelector("[data-testid=orbital-center-icon]")).toBeNull()
  })

  it("draws one of the loading clips inside the sphere once mounted, not in the server markup", async () => {
    installDomShims()
    expect(renderToStaticMarkup(<OrbitalLoader centerIcon />)).not.toContain("orbital-center-icon")
    const view = mount(<OrbitalLoader size="lg" centerIcon />)
    const icon = view.container.querySelector("[data-testid=orbital-center-icon]")
    expect(icon?.querySelector("svg")).not.toBeNull()
  })
})
