"use client";

import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import type { TournamentInvite } from "./client";
import { buttonVariants } from "./primitives";
import { useTournaments } from "./shared";
import { isTabroomUrl, sidebarFromInvite, type TournamentSidebar } from "../sidebar";
import { formatDate } from "./shared";
import { TournamentInvitePage } from "./pages/TournamentInvitePage";

/**
 * Invitation links at the top of a tournament, and the modal that holds the
 * invitation itself. Webpage links open the modal; posted files still download.
 */
export function TournamentInviteLinks({
  invite,
  open,
  pageId,
  onOpen,
  onClose,
}: {
  invite: TournamentInvite;
  open: boolean;
  pageId: number | null;
  onOpen: (pageId?: number | null) => void;
  onClose: () => void;
}) {
  const { client, hrefs } = useTournaments();
  const [scraped, setScraped] = useState<TournamentSidebar | null>(null);
  useEffect(() => {
    let gone = false;
    client.sidebar(invite.id).then((found) => {
      if (!gone && found) setScraped(found);
    });
    return () => {
      gone = true;
    };
  }, [client, invite.id]);
  const sidebar =
    scraped ??
    sidebarFromInvite(invite, {
      fileUrl: (file) => client.fileUrl(invite.id, file),
      pageHref: (page) => `${hrefs.tournament(invite.id)}#page-${page.id}`,
      formatDate: (value, withTime) => formatDate(value, invite.tz, withTime),
    });
  const uploads = (sidebar.groups.find((g) => g.title === "Pages & Uploads")?.links ?? []).filter((l) => !isTabroomUrl(l.href));
  const pages = (invite.Webpages ?? []).filter((page) => page.special !== "main");
  return (
    <>
      <div data-invite-links className="flex flex-wrap gap-1.5">
        <button type="button" className={buttonVariants({ variant: "outline", size: "sm", className: "h-8" })} onClick={() => onOpen(null)}>
          Invitation
        </button>
        {uploads.map((link) =>
          link.download || /\.(pdf|docx?|xlsx?|zip)$/i.test(link.href) ? (
            <a
              key={link.href + link.label}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm", className: "h-8 max-w-full truncate" })}
            >
              {link.label}
            </a>
          ) : (
            <button
              key={link.href + link.label}
              type="button"
              className={buttonVariants({ variant: "outline", size: "sm", className: "h-8 max-w-full truncate" })}
              onClick={() => {
                const match = /#page-(\d+)/.exec(link.href);
                onOpen(match ? Number(match[1]) : null);
              }}
            >
              {link.label}
            </button>
          ),
        )}
        {pages
          .filter((page) => !uploads.some((link) => link.label === page.title))
          .map((page) => (
            <button
              key={page.id}
              type="button"
              className={buttonVariants({ variant: "outline", size: "sm", className: "h-8 max-w-full truncate" })}
              onClick={() => onOpen(page.id)}
            >
              {page.title || "Information"}
            </button>
          ))}
      </div>
      {open ? <InviteModal invite={invite} pageId={pageId} onClose={onClose} /> : null}
    </>
  );
}

function InviteModal({
  invite,
  pageId,
  onClose,
}: {
  invite: TournamentInvite;
  pageId: number | null;
  onClose: () => void;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    if (pageId) document.getElementById(`page-${pageId}`)?.scrollIntoView?.({ block: "start" });
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, pageId]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative my-4 w-full max-w-3xl rounded-xl border bg-background p-4 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-lg font-semibold">
            {invite.name} invitation
          </h2>
          <button type="button" className={buttonVariants({ variant: "ghost", size: "sm" })} onClick={onClose} aria-label="Close invitation">
            <X aria-hidden />
          </button>
        </div>
        <TournamentInvitePage invite={invite} />
      </div>
    </div>
  );
}
