"use client"

/**
 * @fileoverview The file-details note under the docs sidebar's file tree: the
 * open file's publication details — author, publisher, research group, student
 * authors, seasons and publication date — with the publisher's name linking to
 * its page (`/research/publishers/<slug>`), where readers can subscribe.
 *
 * Every file also belongs to one of the official camp publishers, read from
 * the openev code at the end of its name (`… - DDI 2026.docx`), or to
 * "Unsorted". A file not published under a research publisher of its own
 * shows its camp, whose name opens `CampPublisherDialog` — location,
 * contact, dates, cost and Follow. When the camp has a known college
 * wordmark, that logo watermarks the note.
 *
 * "Edit details" opens `FileMetadataDialog`. A file with no details yet shows
 * just its camp line and that button.
 *
 * @module docs/metadata/FileMetadataNote
 */

import { useEffect, useState } from "react"
import { BookUser, Building2, CalendarDays, Info, Pencil, Users } from "lucide-react"
import {
  detectCampPublisher,
  formatSubscriptionPrice,
  publisherHref,
  UNSORTED_PUBLISHER,
  type CampPublisher,
  type FileMetadataResponse,
} from "@debate-ai/file-market"
import { fetchFileMetadata } from "@debate-ai/file-market/client"
import { getSchoolLogo } from "@debate-ai/rankings/src/leaderboard/lib/schoolLogos"
import { cn } from "../../ui/lib/utils"
import { FileMetadataDialog } from "./FileMetadataDialog"
import { CampPublisherDialog } from "./CampPublisherDialog"

export interface FileMetadataNoteProps {
  documentId: number
  title: string
  className?: string
}

/** `"2026-03-14"` → `"Mar 14, 2026"`; anything else as typed. */
export function formatPublishedOn(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
}

/** Whether a file has any details worth showing. */
export function hasFileDetails(details: FileMetadataResponse | null): boolean {
  if (!details) return false
  const m = details.metadata
  return Boolean(
    m.author || details.publisher || m.researchGroup || m.students.length || m.years || m.publishedOn || m.summary,
  )
}

/** PNG/URL for a camp's college wordmark watermark, or `null`. */
export function campSchoolWatermarkSrc(camp: CampPublisher | null | undefined): string | null {
  const logo = getSchoolLogo(camp?.school)
  if (!logo || typeof logo === "function") return null
  return typeof logo === "string" ? logo : logo.src
}

export function FileMetadataNote({ documentId, title, className }: FileMetadataNoteProps) {
  const [details, setDetails] = useState<FileMetadataResponse | null>(null)
  const [editing, setEditing] = useState(false)
  const [campOpen, setCampOpen] = useState<CampPublisher | null>(null)
  const camp = detectCampPublisher(title)
  const watermarkSrc = campSchoolWatermarkSrc(camp)

  useEffect(() => {
    setDetails(null)
    let cancelled = false
    fetchFileMetadata(documentId)
      .then((response) => {
        if (!cancelled) setDetails(response)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [documentId])

  const m = details?.metadata
  const dates = [m?.years, m?.publishedOn ? formatPublishedOn(m.publishedOn) : ""].filter(Boolean).join(" · ")
  const canEdit = details?.canEdit !== false

  return (
    <section
      className={cn("relative shrink-0 overflow-hidden rounded-md border bg-muted/30 px-3 py-2 text-xs", className)}
      aria-label="File details"
      data-testid="file-metadata-note"
    >
      {watermarkSrc && (
        <img
          src={watermarkSrc}
          alt=""
          aria-hidden="true"
          data-testid="file-metadata-school-watermark"
          className="pointer-events-none absolute -right-1 bottom-0 h-[4.5rem] w-auto max-w-[50%] select-none object-contain opacity-[0.14]"
        />
      )}

      <div className="relative">
        {canEdit && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="ml-auto inline-flex items-center gap-1 rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Pencil className="h-3 w-3" /> Edit details
            </button>
          </div>
        )}

        {details && m ? (
          <dl className={cn("space-y-1 text-muted-foreground", canEdit ? "mt-1.5" : undefined)}>
            {m.author && (
              <div className="flex items-start gap-1.5">
                <BookUser className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                <dt className="sr-only">Author</dt>
                <dd className="min-w-0 break-words">By {m.author}</dd>
              </div>
            )}
            <div className="flex items-start gap-1.5">
              <Building2 className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              <dt className="sr-only">Published by</dt>
              {details.publisher ? (
                <dd className="min-w-0 break-words">
                  Published by{" "}
                  <a
                    href={publisherHref(details.publisher.slug)}
                    className="font-medium text-primary underline-offset-2 hover:underline"
                    title={`Open ${details.publisher.name}'s page · ${formatSubscriptionPrice(details.publisher.priceCents)}`}
                  >
                    {details.publisher.name}
                  </a>
                </dd>
              ) : camp ? (
                <dd className="min-w-0 break-words">
                  Published by{" "}
                  <button
                    type="button"
                    onClick={() => setCampOpen(camp)}
                    className="inline-flex items-center gap-0.5 font-medium text-primary underline-offset-2 hover:underline"
                    title={`About ${camp.name}: location, contact, dates and Follow`}
                    data-testid="camp-publisher-link"
                  >
                    {camp.name}
                    <Info className="h-3 w-3" aria-hidden="true" />
                  </button>
                </dd>
              ) : (
                <dd className="min-w-0 break-words" title="No camp code at the end of this file's name">
                  Publisher: {UNSORTED_PUBLISHER}
                </dd>
              )}
            </div>
            {(m.researchGroup || m.students.length > 0) && (
              <div className="flex items-start gap-1.5">
                <Users className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                <dt className="sr-only">Research group</dt>
                <dd className="min-w-0 break-words">
                  {m.researchGroup}
                  {m.researchGroup && m.students.length > 0 ? ": " : ""}
                  {m.students.join(", ")}
                </dd>
              </div>
            )}
            {dates && (
              <div className="flex items-start gap-1.5">
                <CalendarDays className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                <dt className="sr-only">Dates</dt>
                <dd>{dates}</dd>
              </div>
            )}
            {m.summary && <p className="line-clamp-3 break-words pt-0.5">{m.summary}</p>}
            {!hasFileDetails(details) && <p className="pt-0.5">No author or publisher yet.</p>}
          </dl>
        ) : null}
      </div>

      <CampPublisherDialog camp={campOpen} onClose={() => setCampOpen(null)} />

      <FileMetadataDialog
        documentId={editing ? documentId : null}
        title={title}
        onClose={() => setEditing(false)}
        onSaved={setDetails}
      />
    </section>
  )
}
