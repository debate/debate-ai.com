/** `roundWorkspaceActions`: the host's top-bar controls show only while a round or flow is open. */

import { describe, expect, it } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"

import { roundWorkspaceActions } from "../src/utils/round-workspace-actions"

const actions = <a data-host-download>Download</a>

describe("roundWorkspaceActions", () => {
  it("passes the host's controls through while a flow is open", () => {
    const out = roundWorkspaceActions(actions, { ebbActive: false, hasOpenFlow: true })
    expect(renderToStaticMarkup(<>{out}</>)).toContain("data-host-download")
  })

  it("hides them on the start screen (no open flow)", () => {
    expect(roundWorkspaceActions(actions, { ebbActive: false, hasOpenFlow: false })).toBeNull()
  })

  it("hides them while the ebb Flow tab is active, even with a flow selected behind it", () => {
    expect(roundWorkspaceActions(actions, { ebbActive: true, hasOpenFlow: true })).toBeNull()
    expect(roundWorkspaceActions(actions, { ebbActive: true, hasOpenFlow: false })).toBeNull()
  })

  it("returns null when the host passes nothing", () => {
    expect(roundWorkspaceActions(undefined, { ebbActive: false, hasOpenFlow: true })).toBeNull()
  })
})
