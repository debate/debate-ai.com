// @vitest-environment jsdom
/**
 * @fileoverview `WebcamRoomPanel`: the sidebar "Cameras" room UI — joining as
 * the viewer's invite seat or as a spectator, tile states (camera off,
 * connecting, virtual), toggles, camera picker, leave and error display, and
 * collapsing. The room hook is a controllable fake; labels and seat inference
 * are real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

const room = vi.hoisted(() => ({ state: {} as any, args: [] as any[], recorder: vi.fn() }))
vi.mock("../src/webcam/useWebcamRoom", () => ({
  useWebcamRoom: (...args: any[]) => {
    room.args = args
    return room.state
  },
}))
vi.mock("../src/webcam/useRoomSpeechRecorder", () => ({ useRoomSpeechRecorder: room.recorder }))

import { WebcamRoomPanel } from "../src/webcam/WebcamRoomPanel"
import type { Round } from "../src/types/flow"
import { bodyText, byTitle, choose, cleanup, click, mount } from "./dom-helpers"

const round = {
  id: 4,
  slug: "r-4",
  debaters: { aff: ["ann@x.com", "ab@x.com"], neg: ["Bob", ""] },
  judges: ["jo@x.com"],
} as unknown as Round

function freshRoom(over: Record<string, unknown> = {}) {
  return {
    status: "idle",
    error: null,
    self: null,
    participants: [],
    localStream: null,
    camOn: false,
    micOn: false,
    cameras: [],
    cameraId: null,
    toggleCam: vi.fn(),
    toggleMic: vi.fn(),
    selectCamera: vi.fn(async () => {}),
    join: vi.fn(async () => {}),
    leave: vi.fn(),
    ...over,
  }
}

beforeEach(() => {
  room.state = freshRoom()
  room.recorder.mockClear()
})
afterEach(cleanup)

const el = (props: Record<string, unknown> = {}) => createElement(WebcamRoomPanel, { round, ...props } as any)
const joinButton = () => Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("Join as"))!

describe("WebcamRoomPanel", () => {
  it("offers to join as the viewer's seat and passes role and seat to the room", async () => {
    await mount(el({ viewerEmails: ["AB@x.com"], apiBase: "/api-x" }))
    expect(joinButton().textContent).toContain("Join as 2A")
    expect(room.args[1]).toMatchObject({ apiBase: "/api-x", role: "speaker", seat: "2A" })
    expect(bodyText()).not.toContain("isn't on this round's invite")
    await click(joinButton())
    expect(room.state.join).toHaveBeenCalled()
  })

  it("matches non-email invite entries by display name and judges by email", async () => {
    await mount(el({ viewerName: "bob" }))
    expect(joinButton().textContent).toContain("Join as 1N")
    cleanup()
    await mount(el({ viewerEmails: ["jo@x.com"] }))
    expect(joinButton().textContent).toContain("Join as 1J")
    expect(room.args[1].role).toBe("judge")
  })

  it("joins unlabeled and explains why when the viewer is not on the invite", async () => {
    await mount(el({ viewerEmails: ["nobody@x.com"] }))
    expect(joinButton().textContent).toContain("Join as spectator")
    expect(bodyText()).toContain("Your email isn't on this round's invite")
    expect(room.args[1].role).toBe("observer")
  })

  it("previews the local camera before joining", async () => {
    room.state = freshRoom({ localStream: {}, camOn: true })
    await mount(el())
    expect(document.querySelectorAll("figure")).toHaveLength(1)
    expect(document.querySelector("video")).not.toBeNull()
    expect(bodyText()).toContain("You (you)")
  })

  it("shows the room once joined: own tile, remote tiles in each state, head count, and Leave", async () => {
    room.state = freshRoom({
      status: "joined",
      self: { name: "Ann", role: "speaker", seat: "1A" },
      localStream: {},
      camOn: true,
      micOn: true,
      participants: [
        { id: "p1", name: "Bob", role: "speaker", seat: "1N", stream: {}, camOn: true, micOn: true },
        { id: "p2", name: "Cy", role: "judge", seat: "1J", stream: null, camOn: true, micOn: false },
        { id: "p3", name: "Di", role: "observer", seat: null, stream: null, camOn: false },
      ],
    })
    await mount(el())
    expect(room.recorder).toHaveBeenCalledWith(room.state.participants)
    expect(bodyText()).toContain("4 in room")
    expect(bodyText()).toContain("Ann (you)")
    expect(document.querySelectorAll("figure")).toHaveLength(4)
    expect(bodyText()).toContain("Connecting…")
    expect(bodyText()).toContain("Camera off")
    expect(document.querySelectorAll("video")).toHaveLength(2)
    expect(bodyText().match(/Virtual/g)).toHaveLength(3)
    expect(document.querySelectorAll('[aria-label="muted"]').length).toBeGreaterThanOrEqual(2)
    await click(Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("Leave")))
    expect(room.state.leave).toHaveBeenCalled()
    expect(joinButton()).toBeUndefined()
  })

  it("treats a connecting room as joined", async () => {
    room.state = freshRoom({ status: "connecting" })
    await mount(el())
    expect(bodyText()).toContain("Leave")
  })

  it("toggles camera and microphone and reflects their state", async () => {
    room.state = freshRoom({ camOn: true, micOn: false })
    await mount(el())
    const cam = byTitle("Turn camera off")!
    expect(cam.getAttribute("aria-pressed")).toBe("true")
    await click(cam)
    expect(room.state.toggleCam).toHaveBeenCalled()
    const mic = byTitle("Turn microphone on")!
    expect(mic.getAttribute("aria-pressed")).toBe("false")
    await click(mic)
    expect(room.state.toggleMic).toHaveBeenCalled()
  })

  it("lists cameras (falling back to numbered names) and selects one", async () => {
    room.state = freshRoom({
      cameras: [
        { deviceId: "d1", label: "FaceTime" },
        { deviceId: "d2", label: "" },
      ],
      cameraId: "d1",
    })
    await mount(el())
    const select = document.querySelector("select") as HTMLSelectElement
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["FaceTime", "Camera 2"])
    await choose(select, "d2")
    expect(room.state.selectCamera).toHaveBeenCalledWith("d2")
  })

  it("offers the default camera before any is chosen", async () => {
    await mount(el())
    const select = document.querySelector("select") as HTMLSelectElement
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["Default camera"])
  })

  it("shows room errors as an alert and collapses on header click", async () => {
    room.state = freshRoom({ error: "Camera blocked" })
    const m = await mount(el())
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("Camera blocked")
    const header = m.container.querySelector("button[aria-expanded]") as HTMLButtonElement
    await click(header)
    expect(header.getAttribute("aria-expanded")).toBe("false")
    expect(bodyText()).not.toContain("Camera blocked")
    expect(bodyText()).toContain("Cameras")
  })
})
