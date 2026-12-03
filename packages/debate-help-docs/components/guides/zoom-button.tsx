"use client"
/**
 * @file zoom-button.tsx
 * @description Docs zoom controls for the Appearance menu. The level is stored
 * and applied by `lib/docs-zoom.ts` (`--debate-docs-zoom` on `<html>`). While
 * any subscriber is mounted, Ctrl/Cmd and +, -, or 0 do the same and replace
 * the browser's own zoom on docs pages, except while typing in a field.
 *
 * Menu items zoom in / out / reset without closing the dropdown. The old
 * standalone toolbar button (`DocsZoomButton`) remains for tests and any
 * host that still mounts it directly.
 */
import { useEffect, useState } from "react"
import { ZoomIn, ZoomOut } from "lucide-react"
import * as DropdownMenu from "@radix-ui/react-dropdown-menu"
import { buttonVariants } from "../ui/button"
import {
  ZOOM_DEFAULT,
  ZOOM_TOOLTIP,
  commitZoomAction,
  readZoom,
  subscribeDocsZoom,
  writeZoom,
  zoomActionForClick,
} from "../../lib/docs-zoom"

const itemClass =
  "relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"

/** Current zoom level, with shared keyboard shortcuts while any copy is mounted. */
export function useDocsZoom() {
  const [level, setLevel] = useState(ZOOM_DEFAULT)

  useEffect(() => {
    const current = readZoom()
    setLevel(current)
    writeZoom(current)
    return subscribeDocsZoom(setLevel)
  }, [])

  const run = (action: "in" | "out" | "reset") => {
    setLevel(commitZoomAction(level, action))
  }

  return { level, zoomIn: () => run("in"), zoomOut: () => run("out"), reset: () => run("reset") }
}

/** Zoom in / out / reset rows for the Appearance dropdown. */
export function DocsZoomMenuItems() {
  const { level, zoomIn, zoomOut, reset } = useDocsZoom()

  return (
    <>
      <DropdownMenu.Label className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
        Zoom · {level}%
      </DropdownMenu.Label>
      <DropdownMenu.Item
        className={itemClass}
        data-zoom-action="in"
        title={ZOOM_TOOLTIP}
        onSelect={(event) => {
          event.preventDefault()
          zoomIn()
        }}
      >
        <ZoomIn aria-hidden className="size-4 shrink-0" />
        <span className="flex-1">Zoom in</span>
      </DropdownMenu.Item>
      <DropdownMenu.Item
        className={itemClass}
        data-zoom-action="out"
        title={ZOOM_TOOLTIP}
        onSelect={(event) => {
          event.preventDefault()
          zoomOut()
        }}
      >
        <ZoomOut aria-hidden className="size-4 shrink-0" />
        <span className="flex-1">Zoom out</span>
      </DropdownMenu.Item>
      <DropdownMenu.Item
        className={itemClass}
        data-zoom-action="reset"
        disabled={level === ZOOM_DEFAULT}
        onSelect={(event) => {
          event.preventDefault()
          reset()
        }}
      >
        <span className="flex-1">Reset to 100%</span>
      </DropdownMenu.Item>
    </>
  )
}

/** Standalone toolbar button (legacy): click / Ctrl-click / Shift-click. */
export function DocsZoomButton() {
  const { level, zoomIn, zoomOut, reset } = useDocsZoom()

  const onClick = (event: React.MouseEvent) => {
    const action = zoomActionForClick(event)
    if (action === "in") zoomIn()
    else if (action === "out") zoomOut()
    else reset()
  }

  return (
    <button
      type="button"
      aria-label={`Zoom level ${level}%`}
      title={ZOOM_TOOLTIP}
      className={buttonVariants({ size: "sm", className: "gap-2 [&_svg]:size-3.5 [&_svg]:text-fd-muted-foreground" })}
      onClick={onClick}
    >
      <ZoomIn aria-hidden />
      <span>{level}%</span>
    </button>
  )
}
