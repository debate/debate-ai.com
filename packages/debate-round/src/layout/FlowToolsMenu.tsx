/**
 * @fileoverview "Tools for this round" quick-access menu — TODO.md idea #17
 * follow-up (4)'s first concrete slice (see `round/flow-tool-links.ts`'s
 * header comment for the full rationale). Rendered in
 * `layout/FlowPageSidebar.tsx`'s quick-action row alongside the existing
 * split-mode/history/round buttons, so a debater actively flowing a round
 * can jump straight to a flow-driven analysis tool without first finding it
 * in the separate `/tools` grid.
 *
 * The first item, **Open flow as doc**, is an action rather than a link: it
 * saves the selected flow to the signed-in user's files as a REASON
 * document (`round/flow-doc.ts`, `round/save-flow-doc.ts`), links the flow
 * to that file (`round/flow-doc-link.ts`) and opens the editor on it. A
 * linked flow shows **Open saved doc** and **Save new copy** instead. The
 * menu stays open while it works so a failure (signed out, offline) shows
 * under the item instead of vanishing.
 *
 * @module layout/FlowToolsMenu
 */

import Link from "next/link"
import { useRef, useState } from "react"
import { FilePlus, FileText, Loader2, Wrench } from "lucide-react"
import { Button } from "../ui/primitives/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/primitives/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/primitives/tooltip"
import type { Flow } from "../types/flow"
import { buildFlowToolsMenuItems } from "../round/flow-tool-links"
import { findFlowRound, flowDocHtml, flowDocTitle } from "../round/flow-doc"
import { reasonDocHref, saveFlowAsDoc } from "../round/save-flow-doc"
import { checkFlowDoc, readFlowSavedDocId, storeFlowSavedDoc } from "../round/flow-doc-link"
import { useFlowStore } from "../state/store"

/** Props for the FlowToolsMenu component. */
interface FlowToolsMenuProps {
  /** The round workspace's currently selected flow, or null if none is selected. */
  currentFlow: Flow | null
  /** Opens the saved doc; defaults to a full-page navigation (tests stub it). */
  navigate?: (href: string) => void
}

const defaultNavigate = (href: string) => {
  window.location.assign(href)
}

type DocAction = "open" | "copy"

/**
 * **Open flow as doc** and, once the flow remembers a doc
 * (`round/flow-doc-link.ts`), **Open saved doc** / **Save new copy**.
 * Saving links the flow to the new file before navigating; opening a linked
 * doc checks the file first, unlinks one that was deleted and refuses one
 * that isn't the user's. Disabled (but visible) without a flow and while
 * either action runs.
 */
function OpenFlowAsDocItems({ currentFlow, navigate }: { currentFlow: Flow | null; navigate: (href: string) => void }) {
  const rounds = useFlowStore((state) => state.rounds)
  const [busy, setBusy] = useState<DocAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // A ref as well as state: two selects in one tick must not run twice.
  const inFlight = useRef(false)
  const linkedDocId = readFlowSavedDocId(currentFlow)

  const run = async (action: DocAction, work: () => Promise<void>) => {
    if (!currentFlow || inFlight.current) return
    inFlight.current = true
    setBusy(action)
    setError(null)
    setNotice(null)
    try {
      await work()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save this flow to your files.")
    } finally {
      inFlight.current = false
      setBusy(null)
    }
  }

  const saveNew = (flow: Flow) =>
    run(linkedDocId === null ? "open" : "copy", async () => {
      const round = findFlowRound(flow, rounds)
      const saved = await saveFlowAsDoc({ title: flowDocTitle(flow, round), html: flowDocHtml(flow, round) })
      await storeFlowSavedDoc(flow.id, saved.id)
      navigate(saved.href)
    })

  const openLinked = (flow: Flow, docId: number) =>
    run("open", async () => {
      const found = await checkFlowDoc(docId)
      if (found === "missing") {
        await storeFlowSavedDoc(flow.id, null)
        setNotice("The doc this flow was saved as was deleted. Open flow as doc saves a new one.")
        return
      }
      if (found === "forbidden") {
        throw new Error("The saved doc isn't in your files. Save a new copy to get your own.")
      }
      navigate(reasonDocHref(docId))
    })

  const disabled = !currentFlow || busy !== null
  const messages = (
    <>
      {error ? (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      ) : null}
      {notice ? (
        <span role="status" className="text-xs text-muted-foreground">
          {notice}
        </span>
      ) : null}
    </>
  )

  if (linkedDocId === null) {
    const hint = !currentFlow
      ? "Select a flow first"
      : busy
        ? "Saving to your files…"
        : "Save this flow to your files and open it in the REASON editor."
    return (
      <DropdownMenuItem
        disabled={disabled}
        onSelect={(event) => {
          // Keep the menu open so the saving state and any error stay visible.
          event.preventDefault()
          if (currentFlow) void saveNew(currentFlow)
        }}
      >
        <div className="flex items-start gap-2 py-1">
          {busy ? (
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden />
          ) : (
            <FileText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          )}
          <div className="flex flex-col items-start gap-0.5">
            <span className="text-sm">Open flow as doc</span>
            <span className="text-xs text-muted-foreground">{hint}</span>
            {messages}
          </div>
        </div>
      </DropdownMenuItem>
    )
  }

  return (
    <>
      <DropdownMenuItem
        disabled={disabled}
        onSelect={(event) => {
          event.preventDefault()
          if (currentFlow) void openLinked(currentFlow, linkedDocId)
        }}
      >
        <div className="flex items-start gap-2 py-1">
          {busy === "open" ? (
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden />
          ) : (
            <FileText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          )}
          <div className="flex flex-col items-start gap-0.5">
            <span className="text-sm">Open saved doc</span>
            <span className="text-xs text-muted-foreground">
              {busy === "open" ? "Opening…" : "Open the doc this flow was saved as. Later flow edits aren't in it."}
            </span>
            {messages}
          </div>
        </div>
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={disabled}
        onSelect={(event) => {
          event.preventDefault()
          if (currentFlow) void saveNew(currentFlow)
        }}
      >
        <div className="flex items-start gap-2 py-1">
          {busy === "copy" ? (
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden />
          ) : (
            <FilePlus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          )}
          <div className="flex flex-col items-start gap-0.5">
            <span className="text-sm">Save new copy</span>
            <span className="text-xs text-muted-foreground">
              {busy === "copy" ? "Saving to your files…" : "Save the flow as it is now as a new doc and open it."}
            </span>
          </div>
        </div>
      </DropdownMenuItem>
    </>
  )
}

/**
 * Icon-button dropdown listing the flow-driven analysis tools (Argument
 * Tree Outline, AI Response-Outcome Charts, Practice Drills, AI Coach
 * Mode) that act on the round workspace's currently selected flow. Every
 * item is disabled — but still visible, so the tool stays discoverable —
 * until a flow is selected.
 *
 * @param props.currentFlow - See {@link FlowToolsMenuProps.currentFlow}.
 * @param props.navigate - See {@link FlowToolsMenuProps.navigate}.
 */
export function FlowToolsMenu({ currentFlow, navigate = defaultNavigate }: FlowToolsMenuProps) {
  const items = buildFlowToolsMenuItems(currentFlow)

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7">
              <Wrench className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p>Tools for this round</p>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Tools for this round</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <OpenFlowAsDocItems currentFlow={currentFlow} navigate={navigate} />
        <DropdownMenuSeparator />
        {items.map((item) => (
          <DropdownMenuItem key={item.href} disabled={item.disabled} asChild={!item.disabled}>
            {item.disabled ? (
              <div className="flex flex-col items-start gap-0.5 py-1">
                <span className="text-sm">{item.label}</span>
                <span className="text-xs text-muted-foreground">Select a flow first</span>
              </div>
            ) : (
              <Link href={item.href} className="flex flex-col items-start gap-0.5 py-1">
                <span className="text-sm">{item.label}</span>
                <span className="text-xs text-muted-foreground">{item.description}</span>
              </Link>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
