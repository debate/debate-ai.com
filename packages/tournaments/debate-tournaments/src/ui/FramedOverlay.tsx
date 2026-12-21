"use client";

/**
 * An overlay framing another page in an iframe, for the parts of
 * tournament work this app has not rebuilt yet — Tabroom's own
 * administration console at `beta.tabroom.com`, the Debate Majors
 * season calendar — framed over the page rather than navigated away
 * from it.
 *
 * The frame is only mounted once the overlay is open, so the framed
 * page's own bundle is not fetched by the tournaments list.
 */

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, X } from "lucide-react";
import { isTabroomUrl } from "../sidebar";
import { buttonVariants } from "./primitives";

/** Tabroom's beta console, framed in the overlay by default. */
export const TABROOM_BETA_URL = "https://beta.tabroom.com";

export interface FramedOverlayProps {
  open: boolean;
  onClose: () => void;
  /** Where the frame starts; Tabroom's beta console by default. Ignored when `content` is set. */
  url?: string;
  /** The heading, and the dialog's accessible name. */
  title?: string;
  /** A caption under the heading. */
  description?: string;
  /**
   * Inline content for the body, rendered in place of the iframe. When set,
   * the framed page is no longer fetched and no "open in a new tab" control is
   * offered — used for pages this package now owns as React components.
   */
  content?: ReactNode;
  children?: ReactNode;
}

export function FramedOverlay({
  open,
  onClose,
  url = TABROOM_BETA_URL,
  title = "Tabroom",
  description = "Tabroom's own console, framed here so you stay on this page.",
  content,
  children,
}: FramedOverlayProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // Escape closes, and the overlay hands focus back where it came from.
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  // Portalled to the body so an overlay opened from inside a popover (a judge
  // in a bracket hover card) still covers the page: a transformed ancestor
  // would otherwise trap its `position: fixed`.
  const overlay = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      <button type="button" aria-hidden tabIndex={-1} className="absolute inset-0 cursor-default" onClick={onClose} />
      <div className="relative flex h-[min(90vh,56rem)] w-full max-w-6xl flex-col overflow-hidden rounded-xl border bg-card shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{title}</h2>
            {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {content || isTabroomUrl(url) ? null : (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Open in a new tab
                <ExternalLink aria-hidden />
              </a>
            )}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label={`Close ${title} overlay`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-background transition-colors hover:bg-accent"
            >
              <X aria-hidden />
            </button>
          </div>
        </div>
        {children}
        {content ? (
          <div className="min-h-0 flex-1 overflow-auto">{content}</div>
        ) : (
          <iframe
            src={url}
            title={title}
            loading="lazy"
            referrerPolicy="origin"
            className="min-h-0 flex-1 border-0 bg-background"
          />
        )}
      </div>
    </div>
  );
  return typeof document === "undefined" ? overlay : createPortal(overlay, document.body);
}
