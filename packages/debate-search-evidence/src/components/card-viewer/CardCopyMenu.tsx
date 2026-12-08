/**
 * @fileoverview Copy dropdown for a selected Shared Cites card.
 *
 * Opens a menu of clipboard targets (cite, cite with tag, highlighted
 * content, full Markdown) — the same idea as the video watch copy-format
 * menu and the Debate Editor section-copy modes.
 */

"use client"

import { useState, type ComponentType, type SVGProps } from "react"
import { Check, ChevronDown, Copy } from "lucide-react"

import { Button } from "../../ui/primitives/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../ui/primitives/dropdown-menu"
import {
  CARD_COPY_FORMATS,
  formatCardCopy,
  type CardCopyFormat,
  type CopyableCard,
} from "../../lib/card-copy-format"

export interface CardCopyMenuProps {
  /** Card fields used to build clipboard text. */
  card: CopyableCard
  /**
   * Extra classes on the trigger button — use when mounting in a denser
   * sidebar actions row (DEB-579 fumadocs chrome) instead of the card header.
   */
  className?: string
  /** Visible trigger label (default `Copy`). Use `Edit` in the MDX-style Actions rail. */
  label?: string
  /** Tooltip / aria for the trigger. */
  title?: string
  /** Lucide icon for the idle trigger (default {@link Copy}). */
  icon?: ComponentType<SVGProps<SVGSVGElement>>
  /** Test id on the trigger (default `card-copy-menu`). */
  testId?: string
}

/**
 * Copy button with a dropdown of formats. Primary click is not used —
 * every option is chosen from the menu so the target is always explicit.
 * Reusable for the current card header and a future sidebar actions strip.
 */
export function CardCopyMenu({
  card,
  className,
  label = "Copy",
  title = "Copy card text",
  icon: Icon = Copy,
  testId = "card-copy-menu",
}: CardCopyMenuProps) {
  const [copiedFormat, setCopiedFormat] = useState<CardCopyFormat | null>(null)

  const copy = async (format: CardCopyFormat) => {
    const text = formatCardCopy(format, card)
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopiedFormat(format)
      window.setTimeout(() => setCopiedFormat(null), 2000)
    } catch {
      // Clipboard blocked (insecure context or denied permission).
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={className ? `shrink-0 ${className}` : "shrink-0"}
          title={title}
          aria-label={title}
          data-testid={testId}
        >
          {copiedFormat ? <Check className="h-4 w-4 mr-2" /> : <Icon className="h-4 w-4 mr-2" />}
          {label}
          <ChevronDown className="h-3.5 w-3.5 ml-1 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {CARD_COPY_FORMATS.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onSelect={() => {
              void copy(option.value)
            }}
          >
            {copiedFormat === option.value ? "Copied — " : ""}
            {option.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
