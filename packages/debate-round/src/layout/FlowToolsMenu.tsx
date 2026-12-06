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
 * document (`round/flow-doc.ts`, `round/save-flow-doc.ts`) and opens the
 * editor on it. The menu stays open while it saves so a failure (signed
 * out, offline) shows under the item instead of vanishing.
 *
 * @module layout/FlowToolsMenu
 */

import Link from "next/link"
import { useRef, useState } from "react"
import { FileText, Loader2, Wrench } from "lucide-react"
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
import { saveFlowAsDoc } from "../round/save-flow-doc"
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

/**
 * **Open flow as doc**: saves the current flow to the user's files and
 * opens it in the REASON editor. Disabled (but visible) without a flow and
 * while a save is in flight.
 */
function OpenFlowAsDocItem({ currentFlow, navigate }: { currentFlow: Flow | null; navigate: (href: string) => void }) {
  const rounds = useFlowStore((state) => state.rounds)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A ref as well as state: two selects in one tick must not save twice.
  const inFlight = useRef(false)

  const open = async () => {
    if (!currentFlow || inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setError(null)
    const round = findFlowRound(currentFlow, rounds)
    try {
      const saved = await saveFlowAsDoc({ title: flowDocTitle(currentFlow, round), html: flowDocHtml(currentFlow, round) })
      navigate(saved.href)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save this flow to your files.")
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const hint = !currentFlow
    ? "Select a flow first"
    : saving
      ? "Saving to your files…"
      : "Save this flow to your files and open it in the REASON editor."

  return (
    <DropdownMenuItem
      disabled={!currentFlow || saving}
      onSelect={(event) => {
        // Keep the menu open so the saving state and any error stay visible.
        event.preventDefault()
        void open()
      }}
    >
      <div className="flex items-start gap-2 py-1">
        {saving ? (
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden />
        ) : (
          <FileText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        )}
        <div className="flex flex-col items-start gap-0.5">
          <span className="text-sm">Open flow as doc</span>
          <span className="text-xs text-muted-foreground">{hint}</span>
          {error ? (
            <span role="alert" className="text-xs text-destructive">
              {error}
            </span>
          ) : null}
        </div>
      </div>
    </DropdownMenuItem>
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
        <OpenFlowAsDocItem currentFlow={currentFlow} navigate={navigate} />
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
