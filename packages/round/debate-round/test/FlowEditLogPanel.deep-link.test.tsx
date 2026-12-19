// @vitest-environment jsdom
/**
 * @fileoverview `?flowEdit=` deep links into the Flow Edit Log panel — the
 * link Settings → Saved data → **Flow Edit Log** → **Manage** uses for an
 * entry whose `flowId` it can't open on `/debate` (`buildFlowEditOpenHref`).
 * The named entry is outlined, marked `aria-current` and scrolled into view
 * once (also when it only arrives with the account's tool-record pull); an id
 * that isn't on this device shows a note instead.
 */

import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  beginToolRecordPull,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state"

import { FlowEditLogPanel } from "../src/panels/FlowEditLogPanel"
import type { FlowEdit } from "../src/flow/shared-flow-sync"
import {
  FLOW_EDIT_ID_MAX,
  FLOW_EDIT_LINK_PARAM,
  FLOW_EDIT_LOG_PANEL_ANCHOR,
  FLOW_EDITS_PAGE_HREF,
  buildFlowEditOpenHref,
  parseFlowEditLinkId,
} from "../src/state/flowEditLinks"

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }))

const edit = (id: string, content: string, flowId: unknown = 7): FlowEdit =>
  ({ id, flowId, boxPath: [0, 1], authorId: "alice", content, timestampMs: 1 }) as FlowEdit

let container: HTMLDivElement
let root: Root | undefined
const scrolled: Element[] = []

async function open(search: string, edits: FlowEdit[]) {
  localStorage.setItem("flowEdits", JSON.stringify(edits))
  nav.params = new URLSearchParams(search)
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(createElement(FlowEditLogPanel))
  })
}

/** The wrapper of the logged edit whose content is `content`. */
const row = (content: string) =>
  [...document.querySelectorAll('[data-slot="panel-row"]')].find((el) => el.textContent?.includes(content))
    ?.parentElement ?? null

const linkedNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("linked flow edit")) ?? null

beforeEach(() => {
  localStorage.clear()
  resetToolRecordPull()
  scrolled.length = 0
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  container?.remove()
  resetToolRecordPull()
  localStorage.clear()
})

describe("flow edit links", () => {
  it("builds the Flow stage link with the edit id encoded and the panel anchor", () => {
    expect(FLOW_EDIT_LINK_PARAM).toBe("flowEdit")
    expect(FLOW_EDITS_PAGE_HREF).toBe("/research?section=workspace&stage=flow")
    expect(FLOW_EDIT_LOG_PANEL_ANCHOR).toBe("panel-flow-edit-log")
    expect(buildFlowEditOpenHref("e1")).toBe("/research?section=workspace&stage=flow&flowEdit=e1#panel-flow-edit-log")
    expect(buildFlowEditOpenHref("a b&c#d")).toBe(
      "/research?section=workspace&stage=flow&flowEdit=a%20b%26c%23d#panel-flow-edit-log",
    )
  })

  it("accepts a trimmed, bounded id without control characters", () => {
    expect(parseFlowEditLinkId(" edit-1-abc ")).toBe("edit-1-abc")
    expect(parseFlowEditLinkId("x".repeat(FLOW_EDIT_ID_MAX))).toBe("x".repeat(FLOW_EDIT_ID_MAX))
    for (const value of [undefined, null, 42, {}, "", "   ", "a\nb", "a\u007fb", "x".repeat(FLOW_EDIT_ID_MAX + 1)]) {
      expect(parseFlowEditLinkId(value), JSON.stringify(value) ?? "undefined").toBeNull()
    }
  })
})

describe("FlowEditLogPanel ?flowEdit= deep link", () => {
  it("outlines, marks and scrolls to the linked edit only", async () => {
    await open("section=workspace&stage=flow&flowEdit=e2", [
      edit("e1", "First"),
      edit("e2", "Second"),
      edit("e3", "Third", 9),
    ])
    const linked = row("Second")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(linked.hasAttribute("data-linked")).toBe(true)
    expect(linked.querySelector('[data-slot="panel-row"]')!.className).toContain("ring-2")
    expect(scrolled).toEqual([linked])
    for (const other of [row("First")!, row("Third")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false)
      expect(other.querySelector('[data-slot="panel-row"]')!.className).not.toContain("ring-2")
    }
    expect(linkedNote()).toBeNull()
  })

  it("finds an entry whose flowId is malformed — the case Manage links here for", async () => {
    await open(`flowEdit=${encodeURIComponent(" a b&c ")}`, [edit("a b&c", "Bad flow", "abc")])
    expect(row("Bad flow")!.getAttribute("aria-current")).toBe("true")
  })

  it("says so when the linked edit isn't on this device and the account wasn't checked", async () => {
    await open("flowEdit=missing", [edit("e1", "First")])
    expect(linkedNote()?.textContent).toContain("isn't on this device, and your account couldn't be checked")
    expect(row("First")!.hasAttribute("aria-current")).toBe(false)
    expect(scrolled).toEqual([])
  })

  it("shows the note above the empty state when there are no edits at all", async () => {
    await open("flowEdit=missing", [])
    expect(linkedNote()).not.toBeNull()
    expect(document.body.textContent).toContain("No flow edits yet")
  })

  it("waits for the account pull, then finds an edit that arrives with it", async () => {
    beginToolRecordPull()
    await open("flowEdit=e9", [edit("e1", "First")])
    expect(linkedNote()?.textContent).toContain("Looking for the linked flow edit")
    expect(scrolled).toEqual([])

    await act(async () => {
      const merged = JSON.stringify([edit("e1", "First"), edit("e9", "From the account")])
      localStorage.setItem("flowEdits", merged)
      window.dispatchEvent(new StorageEvent("storage", { key: "flowEdits", newValue: merged }))
      markToolRecordCollectionPulled("flowEdits", true)
    })

    const linked = row("From the account")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    expect(linkedNote()).toBeNull()
  })

  it("says the account was checked when the pull finished without the edit", async () => {
    beginToolRecordPull()
    await open("flowEdit=gone", [edit("e1", "First")])
    await act(async () => {
      markToolRecordCollectionPulled("flowEdits", true)
    })
    expect(linkedNote()?.textContent).toContain("isn't on this device or in your account")
  })

  it("does nothing without the param", async () => {
    await open("section=workspace&stage=flow", [edit("e1", "First")])
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(linkedNote()).toBeNull()
    expect(scrolled).toEqual([])
  })
})
