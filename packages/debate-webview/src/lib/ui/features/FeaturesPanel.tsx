/**
 * @fileoverview Features page panel — the single page that outlines every
 * user-facing surface in the app.
 *
 * The dock's Settings menu already links to most of these, but as a flat,
 * unexplained list of forty-odd items; `/research` and `/coaching` each tab
 * across one package's panels. This panel is the whole map:
 * `feature-catalog.ts`'s `APP_FEATURES` grouped into categories, filtered by
 * one free-text box (which also matches each entry's route and hidden
 * search tags), with a category sidebar (a compact horizontal strip on narrow
 * screens) that picks which category's cards are shown.
 *
 * The presentation is a marketing page rather than a settings list, using the
 * primitives in `./effects` — an aurora hero, counted-up totals, a ticker of
 * every surface, an Untitled UI–style alternating Workspaces Features list
 * (rounded preview frames, generous vertical rhythm), and spotlight cards in
 * the catalog that reveal as they scroll in. Catalog card colour comes from
 * `globals.css`'s `--accent-hue` / `--accent-secondary-hue` pair rather than a
 * palette of the page's own, so the page reads as part of the app in both
 * light and dark. Each catalog card rotates that accent by its own angle
 * (`cardHueShift`) for its hover state alone, so pointing at a card lights it
 * in a colour no neighbour shares while the grid at rest stays on the single
 * app accent.
 *
 * It has no store of its own: every card just links to a surface that
 * already manages its own state.
 *
 * @module features/FeaturesPanel
 */

"use client";

import { useEffect, useId, useMemo, useRef, useState, type ComponentType, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import {
  Dumbbell,
  ExternalLink,
  FileText,
  Library,
  Play,
  Radar,
  Search,
  Sparkles,
  Table2,
  Trophy,
  Users,
} from "lucide-react";

import { DownloadAppButton } from "react-app-store-buttons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../ui/primitives/dialog";

import { EXTENSION_ID } from "../../config/site";
import { Input } from "../../../ui/primitives/input";
import { Skeleton } from "../../../ui/primitives/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../ui/primitives/tooltip";
import { cn } from "../../../ui/lib/utils";
import { EmptyState } from "../../../ui/panels/panel-shell";
import {
  AuroraBackdrop,
  cardHueShift,
  CountUp,
  Marquee,
  Reveal,
  SpotlightCard,
} from "./effects";
import {
  APP_FEATURES,
  buildFeatureSections,
  searchFeatures,
  type FeatureCategory,
  type FeatureEntry,
} from "../../feature-catalog";
import { BetaDevelopmentBadge } from "./BetaDevelopmentBadge";
import { HOMEPAGE_BADGE_ROWS } from "./homepage-badges";
import {
  OUTCOMES_PROMO_ALT,
  OUTCOMES_PROMO_CAPTION,
  OUTCOMES_PROMO_IMAGE,
  PRACTICE_OUTCOMES_HREF,
  README_BANNER,
  README_SHOWCASE,
  README_VIDEO,
  type ReadmeBadge,
} from "./readme-media";
import {
  IOS_SIDELOAD_GUIDE_URL,
  DESKTOP_DOWNLOADS,
  EXTENSION_DOWNLOAD_FEATURES,
  type DesktopPlatform,
} from "./desktop-downloads";
import { LATEST_VIDEOS, type RecentFullDebate, type RecentVideo } from "./recent-media";
import { ContinueWork } from "./ContinueWork";
import type { LatestOutlineFile } from "@debate-ai/reason-docs/lib/topic-starters/latest-files";
import {
  CARDS_CAPABILITIES,
  CARDS_DOIS,
  CARDS_OVERVIEW,
  CARDS_VISION,
} from "./cards-vision";
import {
  emptyDownloadCounts,
  fetchDownloadCounts,
  recordDownloadClick,
  type DownloadTarget,
} from "../../analytics/amplitude/download-clicks";

/**
 * A glyph per category for the sidebar / tab strip. Keyed by the same slugs
 * `FEATURE_CATEGORY_LABELS` uses. Category panels themselves no longer repeat
 * the icon + title + description header — the selected tab already names the
 * destination.
 */
const CATEGORY_ICONS: Record<FeatureCategory, ComponentType<{ className?: string }>> = {
  evidence: Library,
  collaboration: Users,
  round: Table2,
  practice: Dumbbell,
  recognition: Trophy,
  documents: FileText,
};

/** Slug of the Mission & Overview tab, which sits ahead of the feature categories. */
const CARDS_TAB = "cards";

/**
 * Shared Google Drive folder of PDF guides under the Documents tab. Linked
 * out rather than embedded so Drive's viewer script never loads on this page.
 */
const DOCUMENTS_DRIVE_FOLDER_ID = "1inxyWjAkPiyJ9BdspbhV20_-xRIc8RJn";
const DOCUMENTS_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${DOCUMENTS_DRIVE_FOLDER_ID}`;

/** One row of the README's badges, each linked where the README links it. */
function ReadmeBadgeRow({ row }: { row: readonly ReadmeBadge[] }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 lg:justify-start">
      {row.map((badge) => {
        const image = (
          <img
            src={badge.src}
            alt={badge.alt}
            loading="lazy"
            decoding="async"
            className="block w-auto"
            style={{ height: badge.height ?? 20 }}
          />
        );
        return badge.href ? (
          <a
            key={badge.src}
            href={badge.href}
            target="_blank"
            rel="noopener noreferrer"
            className="transition-opacity hover:opacity-80"
          >
            {image}
          </a>
        ) : (
          <span key={badge.src}>{image}</span>
        );
      })}
    </div>
  );
}

/** Documents-tab callout: open/download the shared PDF folder on Drive (no embed). */
function DocumentsFolder() {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
      data-testid="documents-folder-links"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">PDF guides and handouts</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          View or download the shared folder in Google Drive.
        </p>
      </div>
      <a
        href={DOCUMENTS_DRIVE_FOLDER_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
      >
        Open in Google Drive
        <ExternalLink className="size-3.5" />
      </a>
    </div>
  );
}

/**
 * Practice & Coaching tab callout: Alternatives / rebuttal-redos thumbnail +
 * caption. Kept out of `APP_FEATURES` so the catalog's unique-route rule is
 * free to list other `/videos` destinations later. Rendered only while that
 * tab is selected — other catalog tabs must not show it.
 */
function PracticeOutcomesPromo() {
  return (
    <a
      href={PRACTICE_OUTCOMES_HREF}
      className="group mx-auto flex w-full max-w-[22rem] flex-col gap-3 text-left transition-opacity hover:opacity-90 sm:max-w-[25rem]"
      data-testid="outcomes-promo"
      aria-label="Alternative video outcomes"
    >
      <img
        src={OUTCOMES_PROMO_IMAGE}
        alt={OUTCOMES_PROMO_ALT}
        loading="lazy"
        decoding="async"
        width={400}
        height={360}
        className="aspect-[10/9] w-full rounded-lg border border-border bg-card object-cover shadow-sm transition-transform group-hover:scale-[1.02]"
      />
      <span className="text-sm leading-snug text-pretty text-muted-foreground" data-testid="practice-outcomes-link">
        {OUTCOMES_PROMO_CAPTION}
      </span>
    </a>
  );
}

/**
 * The README's banner, doubled as the door to the project's YouTube video.
 *
 * The banner and the video are one element: the image is the poster, and the
 * embed is laid over it on click rather than replacing it, so pressing play
 * doesn't move the heading beneath it.
 *
 * Mounting the embed on click also keeps the page light — an embed pulls the
 * whole third-party player, script, fonts and tracking down the moment it is in
 * the document, and this page is a marketing surface most visitors reach after
 * already passing the Turnstile gate. Nothing from YouTube is requested until
 * someone asks for it.
 *
 * `rel="0"` on the embed keeps YouTube from offering "more from this channel"
 * beneath the player, which would pull the reader out of the page they came
 * for. The `youtube-nocookie` host (see `readme-media.ts`) is the privacy half
 * of the same decision: no tracking cookies until playback actually starts.
 */
function FeatureVideo() {
  const [play, setPlay] = useState(false);

  return (
    // 16:9 whatever the poster's own shape: the README banner is ~2.6:1, so the
    // frame is fixed here and the poster is letterboxed over a blurred copy of
    // itself rather than cropped or stretched.
    <div
      className="relative mx-auto aspect-video w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
      data-testid="hero-video-frame"
    >
      <img
        src={README_BANNER}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-2xl"
      />
      <img src={README_BANNER} alt="Debate AI" className="absolute inset-0 size-full object-contain" />
      {play ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${README_VIDEO.id}?rel=0`}
          title={README_VIDEO.title}
          referrerPolicy="strict-origin-when-cross-origin"
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 size-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlay(true)}
          className="group absolute inset-0 block w-full cursor-pointer"
          aria-label={`Play video: ${README_VIDEO.title}`}
        >
          <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent transition-opacity group-hover:opacity-90" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm transition-transform group-hover:scale-110">
              <Play className="size-7 translate-x-0.5 text-white" fill="currentColor" />
            </span>
          </span>
          <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 px-4 pb-3 text-left">
            <span className="text-sm font-semibold text-white">{README_VIDEO.title}</span>
            <a
              href={README_VIDEO.watchUrl}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 text-xs text-white/80 underline underline-offset-2 hover:text-white"
              // The play button is a <button>, so this link sits inside it.
              // Without stopping the click, following the link would mount the
              // embed and then navigate away from the page that mounted it.
              onClick={(event) => event.stopPropagation()}
            >
              Watch on YouTube
            </a>
          </span>
        </button>
      )}
    </div>
  );
}

/**
 * Fixed-size frame for one store badge.
 *
 * The badge artwork comes in different aspect ratios, so every badge is
 * stretched to the same 3:1 box (the library's inline `height` is overridden) so
 * the row of badges reads as uniform buttons. The ratios are close to 3:1, so the
 * stretch is slight.
 *
 * Badges ship as black store artwork; hover / keyboard-focus invert flips them
 * to white so the row stays readable on both light and dark page accents.
 */
function StoreBadgeFrame({ children }: { children: ReactNode }) {
  return (
    <div className="aspect-[3/1] w-full [&>a]:flex [&>a]:size-full [&_img]:h-full! [&_img]:w-full [&_img]:object-fill [&_img]:transition-[filter] [&_img]:duration-200 hover:[&_img]:invert focus-within:[&_img]:invert">
      {children}
    </div>
  );
}

/**
 * Width of one cell in the downloads row (Chrome, Microsoft, Mac App Store,
 * Linux, App Store, Google Play). Three to a row, so the six cells split into
 * two even rows and every cell is the same size.
 */
const DOWNLOAD_CELL_CLASS =
  "flex min-w-0 max-w-44 basis-[calc((100%-1.5rem)/3)] flex-col items-center gap-1";

/** Unique-IP download counter under a store badge; hidden until the first visitor. */
function UniqueDownloadCount({ count, target }: { count: number; target: DownloadTarget }) {
  if (count <= 0) return null;
  const label = `${count.toLocaleString()} unique download${count === 1 ? "" : "s"}`;
  return (
    <span
      className="text-[10px] tabular-nums text-muted-foreground"
      data-testid={`download-count-${target}`}
      title={label}
      aria-label={label}
    >
      <CountUp value={count} /> unique
    </span>
  );
}

/**
 * Loads unique-IP download counters and records clicks for the six store cells.
 * Amplitude only receives "Download Clicked" when the Worker inserts a new row.
 */
function useDownloadCounters() {
  const [counts, setCounts] = useState(emptyDownloadCounts);

  useEffect(() => {
    const controller = new AbortController();
    void fetchDownloadCounts(controller.signal).then(setCounts);
    return () => controller.abort();
  }, []);

  const track = (target: DownloadTarget) => {
    void recordDownloadClick(target).then((result) => {
      setCounts(result.counts);
    });
  };

  return { counts, track };
}

/** Fires `onDownload` when a click lands on (or inside) an `<a>` without blocking navigation. */
function onDownloadAnchorClick(
  event: ReactMouseEvent<HTMLElement>,
  onDownload: () => void,
): void {
  if (!(event.target as HTMLElement).closest("a")) return;
  onDownload();
}

/**
 * The Chrome Web Store button, a cell of the same size and badge style as the
 * desktop, iOS and Android cells. Hovering or keyboard-focusing it shows a
 * tooltip listing what only the extension does.
 *
 * The same list is also rendered as a visually hidden description that the
 * link points at with `aria-describedby`, so screen readers get it whether or
 * not the tooltip is open. Touch devices never open Radix tooltips from a tap,
 * so a tap simply follows the link to the Chrome Web Store.
 */
function ChromeExtensionCell({
  count,
  onDownload,
}: {
  count: number;
  onDownload: () => void;
}) {
  const descriptionId = useId();
  const cellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The badge library renders the anchor and takes no ARIA props.
    cellRef.current?.querySelector("a")?.setAttribute("aria-describedby", descriptionId);
  }, [descriptionId]);

  const features = EXTENSION_DOWNLOAD_FEATURES.map((feature) => (
    <li key={feature.title}>
      <span className="font-medium">{feature.title}{/[?!.]$/.test(feature.title) ? "" : "."}</span> {feature.detail}
    </li>
  ));

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          ref={cellRef}
          className={DOWNLOAD_CELL_CLASS}
          data-testid="extension-download"
          aria-describedby={descriptionId}
          onClick={(event) => onDownloadAnchorClick(event, onDownload)}
        >
          <StoreBadgeFrame>
            <DownloadAppButton
              platform="chrome-extension"
              appId={EXTENSION_ID}
              alt="Add Debate AI to Chrome from the Chrome Web Store"
              autoHighlight
            />
          </StoreBadgeFrame>
          <ul id={descriptionId} className="sr-only" data-testid="extension-features">
            {features}
          </ul>
          <UniqueDownloadCount count={count} target="chrome-extension" />
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6} className="max-w-xs text-left" data-testid="extension-tooltip">
        <ul className="flex flex-col gap-1.5">{features}</ul>
      </TooltipContent>
    </Tooltip>
  );
}

/** Google Play, as a cell of the same size as the desktop and iOS cells. */
function GooglePlayCell({ count, onDownload }: { count: number; onDownload: () => void }) {
  return (
    <div
      className={DOWNLOAD_CELL_CLASS}
      data-testid="app-downloads"
      onClick={(event) => onDownloadAnchorClick(event, onDownload)}
    >
      <StoreBadgeFrame>
        <DownloadAppButton platform="android" appId="com.debate.ai" autoHighlight />
      </StoreBadgeFrame>
      <UniqueDownloadCount count={count} target="android" />
    </div>
  );
}

/**
 * One platform's installer badge (recommended format only — no format names
 * under the button).
 *
 * Every cell is a plain link to the primary installer, so it downloads without
 * JS. The iOS cell adds a click handler on top: the build is an unsigned `.ipa`
 * that has to be sideloaded, so the same click that lets the download start
 * also opens a dialog with the steps. The external guide is not opened
 * automatically — the dialog has a manual "Open sideload guide" link. The
 * default action is left alone so the browser still follows the `href` to
 * fetch the file.
 */
function DesktopDownloadCell({
  platform,
  count,
  onDownload,
}: {
  platform: DesktopPlatform;
  count: number;
  onDownload: () => void;
}) {
  const [primary] = platform.installers;
  const [guideOpen, setGuideOpen] = useState(false);
  const isIos = platform.id === "ios";

  const onCellClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (!(event.target as HTMLElement).closest("a")) return;
    onDownload();
    if (isIos) setGuideOpen(true);
  };

  return (
    <>
      <div
        className={DOWNLOAD_CELL_CLASS}
        data-testid={`desktop-download-${platform.id}`}
        onClick={onCellClick}
      >
        <StoreBadgeFrame>
          <DownloadAppButton
            platform={platform.id}
            href={primary.href}
            newTab={false}
            alt={`Download for ${platform.name}`}
            autoHighlight
          />
        </StoreBadgeFrame>
        <UniqueDownloadCount count={count} target={platform.id} />
      </div>
      {isIos ? (
        <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
          <DialogContent data-testid="ios-sideload-dialog">
            <DialogHeader>
              <DialogTitle>Sideload Debate AI on iPhone/iPad</DialogTitle>
              <DialogDescription>
                Your download of the Debate AI .ipa has started. The build is unsigned, so it is installed by sideloading
                rather than from the App Store.
              </DialogDescription>
            </DialogHeader>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>Wait for the .ipa to finish downloading, then save it to Files or your computer.</li>
              <li>Install a sideloading tool (AltStore, Sideloadly or similar) and sign in with your Apple ID.</li>
              <li>Open the .ipa with the tool and install it on your iPhone or iPad.</li>
              <li>Trust the developer under Settings, General, VPN &amp; Device Management, then open Debate AI.</li>
            </ol>
            <DialogFooter className="gap-2 sm:justify-start">
              <a
                href={IOS_SIDELOAD_GUIDE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
                data-testid="ios-sideload-guide-link"
              >
                Open sideload guide
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
              <a
                href={primary.href}
                className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
                data-testid="ios-download-again-link"
                onClick={onDownload}
              >
                Download .ipa again
              </a>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/** The six store badges under the homepage slogan, with unique-IP download counters. */
function NativeDownloadsRow() {
  const { counts, track } = useDownloadCounters();
  return (
    <div className="flex w-full flex-wrap items-start justify-center gap-3 lg:justify-start" data-testid="desktop-downloads">
      <ChromeExtensionCell count={counts["chrome-extension"]} onDownload={() => track("chrome-extension")} />
      {DESKTOP_DOWNLOADS.map((platform) => (
        <DesktopDownloadCell
          key={platform.id}
          platform={platform}
          count={counts[platform.id]}
          onDownload={() => track(platform.id)}
        />
      ))}
      <GooglePlayCell count={counts.android} onDownload={() => track("android")} />
    </div>
  );
}

/** Props for {@link FeaturesPanel}. */
export interface FeaturesPanelProps {
  /** Catalog to render; defaults to every feature in the app. */
  entries?: FeatureEntry[];
  /**
   * Whether Mission & Overview is the first tab (and the landing tab). Defaults
   * to `true`; pass `false` to render the feature categories alone.
   */
  cards?: boolean;
  /** Extra classes for the outer element. */
  className?: string;
}

/** "12 cards · 3 days ago" under an outline file's name, from what the file
 *  index knows about it; either half drops out when unknown. */
export function outlineFileMeta(file: LatestOutlineFile, now: number = Date.now()): string {
  const parts: string[] = [];
  if (file.quoteCount) parts.push(`${file.quoteCount.toLocaleString()} card${file.quoteCount === 1 ? "" : "s"}`);
  else if (file.pageCount) parts.push(`${file.pageCount.toLocaleString()} page${file.pageCount === 1 ? "" : "s"}`);
  const updated = file.updatedAt ? Date.parse(file.updatedAt) : Number.NaN;
  if (!Number.isNaN(updated)) {
    const days = Math.max(0, Math.floor((now - updated) / 86_400_000));
    parts.push(days === 0 ? "today" : days === 1 ? "yesterday" : days < 30 ? `${days} days ago` : new Date(updated).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }));
  }
  return parts.join(" · ") || "Outline file";
}

/**
 * The "Latest outline files" marquee: one tile per file, linking to it.
 *
 * @param props.files - From `/api/homepage/latest-outlines`.
 */
export function LatestOutlinesStrip({ files }: { files: readonly LatestOutlineFile[]; now?: number }) {
  return (
    <section className="mb-10 w-full" aria-label="Latest outline files" data-testid="latest-outlines">
      <h2 className="sr-only">
        Latest outline files
      </h2>
      <Marquee durationSeconds={48}>
        {files.map((file) => (
          <a
            key={file.id}
            href={file.href}
            title={file.topicName ? `${file.title} (${file.topicName})` : file.title}
            className="flex w-[170px] shrink-0 flex-col gap-0.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-left transition-colors hover:bg-accent"
          >
            <span className="flex items-center gap-1.5">
              <span className="da-chip text-[10px]">{file.formatLabel}</span>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{file.topicCode}</span>
            </span>
            <span className="line-clamp-1 text-sm font-semibold text-foreground">{file.title}</span>
          </a>
        ))}
      </Marquee>
    </section>
  );
}

/** How many thumbnail-shaped placeholders the Latest videos marquee shows
 *  while `/api/homepage/latest-videos` is in flight. */
export const LATEST_VIDEO_SKELETON_COUNT = 4;

/**
 * Compact video-tile skeletons matching the loaded thumb size
 * (`w-[148px] sm:w-[176px]` + `aspect-video` + two title lines).
 */
export function LatestVideoSkeletons({ count = LATEST_VIDEO_SKELETON_COUNT }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          data-testid="latest-video-skeleton"
          className="flex w-[148px] shrink-0 flex-col gap-1 rounded-lg border border-border bg-card p-1.5 sm:w-[176px]"
        >
          <Skeleton className="aspect-video w-full rounded-md" />
          <Skeleton className="h-3 w-[90%]" />
          <Skeleton className="h-3 w-[60%]" />
        </div>
      ))}
    </>
  );
}

/** Relative age for a full-debate tile (same buckets as outline meta). */
export function fullDebateWhen(timestamp: number, now = Date.now()): string {
  const days = Math.max(0, Math.floor((now - timestamp) / 86_400_000));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * The "Latest full debates" marquee: Aff vs Neg tiles where both speech docs
 * are stored. Hidden until `/api/homepage/latest-full-debates` returns rows.
 *
 * @param props.debates - From `/api/homepage/latest-full-debates`.
 */
export function LatestFullDebatesStrip({ debates }: { debates: readonly RecentFullDebate[]; now?: number }) {
  return (
    <section className="mb-10 w-full" aria-label="Latest full debates" data-testid="latest-full-debates">
      <h2 className="sr-only">Latest full debates</h2>
      <Marquee durationSeconds={52}>
        {debates.map((debate) => (
          <a
            key={debate.id}
            href={debate.href}
            title={debate.title}
            className="flex w-[200px] shrink-0 flex-col gap-0.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-left transition-colors hover:bg-accent"
          >
            <span className="flex items-center gap-1.5">
              <span className="da-chip text-[10px]">{debate.formatLabel}</span>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {debate.round ? `R${debate.round}` : "Round"}
              </span>
            </span>
            <span className="line-clamp-1 text-sm font-semibold leading-snug text-foreground">{debate.title}</span>
          </a>
        ))}
      </Marquee>
    </section>
  );
}

/**
 * Renders the features page: a searchable, category-grouped outline of every
 * surface in the app.
 *
 * @param props - See {@link FeaturesPanelProps}.
 * @returns The features page element.
 */
export function FeaturesPanel({ entries = APP_FEATURES, cards: cardsEnabled = true, className }: FeaturesPanelProps) {
  const [query, setQuery] = useState("");
  const [hueOffset, setHueOffset] = useState(0);
  const [latestVideos, setLatestVideos] = useState<RecentVideo[]>(LATEST_VIDEOS);
  const [latestVideosLoading, setLatestVideosLoading] = useState(true);
  // No placeholder: the outline and full-debate strips stay hidden until real
  // rows arrive, rather than linking made-up titles.
  const [latestOutlines, setLatestOutlines] = useState<LatestOutlineFile[]>([]);
  const [latestFullDebates, setLatestFullDebates] = useState<RecentFullDebate[]>([]);

  useEffect(() => {
    setHueOffset(Math.floor(Math.random() * 360));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchHomepage = async () => {
      try {
        const [videosRes, outlinesRes, debatesRes] = await Promise.allSettled([
          fetch("/api/homepage/latest-videos?limit=10"),
          fetch("/api/homepage/latest-outlines?limit=12"),
          fetch("/api/homepage/latest-full-debates?limit=12"),
        ]);
        if (cancelled) return;
        if (videosRes.status === "fulfilled") {
          const data = await videosRes.value.json().catch(() => null);
          if (Array.isArray(data) && data.length > 0) setLatestVideos(data);
        }
        if (outlinesRes.status === "fulfilled") {
          const data = await outlinesRes.value.json().catch(() => null);
          if (Array.isArray(data) && data.length > 0) setLatestOutlines(data);
        }
        if (debatesRes.status === "fulfilled") {
          const data = await debatesRes.value.json().catch(() => null);
          if (Array.isArray(data) && data.length > 0) setLatestFullDebates(data);
        }
      } finally {
        if (!cancelled) setLatestVideosLoading(false);
      }
    };
    fetchHomepage();
    return () => {
      cancelled = true;
    };
  }, []);

  const sections = useMemo(
    () => buildFeatureSections(searchFeatures(entries, query)),
    [entries, query],
  );

  // One tab is shown at a time. Mission & Overview comes first and is the
  // landing tab; the feature categories follow in catalog order. A
  // `#<category>` hash (the old jump-row links) picks its tab instead, and
  // `#cards` / `#cards-vision` picks Mission & Overview. Typing a search while
  // Mission & Overview is only the default lands on the first category that
  // still matches; when a search empties the selected category, the first
  // category that still has matches is shown rather than an empty panel.
  const [activeCategory, setActiveCategory] = useState<FeatureCategory | typeof CARDS_TAB | null>(null);
  const requestedTab = activeCategory ?? (cardsEnabled && !query.trim() ? CARDS_TAB : null);
  const showCards = cardsEnabled && requestedTab === CARDS_TAB;
  const activeSection = showCards
    ? undefined
    : (sections.find((section) => section.category === requestedTab) ?? sections[0]);
  const tabCount = sections.length + (cardsEnabled ? 1 : 0);

  const tabItems = [
    ...(cardsEnabled
      ? [
          {
            key: CARDS_TAB as FeatureCategory | typeof CARDS_TAB,
            label: "Mission & Overview",
            count: CARDS_VISION.length,
            Icon: Sparkles as ComponentType<{ className?: string }>,
            selected: showCards,
            controls: "cards-vision",
          },
        ]
      : []),
    ...sections.map((section) => ({
      key: section.category as FeatureCategory | typeof CARDS_TAB,
      label: section.label,
      count: section.entries.length,
      Icon: CATEGORY_ICONS[section.category],
      selected: !showCards && section.category === activeSection?.category,
      controls: section.category as string,
    })),
  ];

  // Arrow keys (either axis, since the list is vertical in the sidebar and
  // horizontal in the narrow-screen strip) move between tabs, Home/End jump to
  // the ends; the tab landed on is selected, as in the ARIA tabs pattern.
  const onTabListKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const keys = ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0 || buttons.length === 0) return;
    event.preventDefault();
    const last = buttons.length - 1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : event.key === "ArrowDown" || event.key === "ArrowRight"
            ? (current + 1) % buttons.length
            : (current - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
    buttons[next].click();
  };

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash === CARDS_TAB || hash === "cards-vision") setActiveCategory(CARDS_TAB);
    else if (hash && hash in CATEGORY_ICONS) setActiveCategory(hash as FeatureCategory);
  }, []);

  // A card's hover colour comes from its place in the whole catalog plus the
  // randomized page-load offset, not in the filtered grid, so a feature keeps
  // the same colour while someone types rather than every card changing hue on
  // each keystroke.
  const hueShifts = useMemo(() => {
    const byId = new Map<string, number>();
    entries.forEach((entry, index) => byId.set(entry.id, cardHueShift(index, hueOffset)));
    return byId;
  }, [entries, hueOffset]);

  // Two ticker rows out of one list, so the second can run the other way and
  // the pair doesn't read as one long line wrapped twice.
  const tickerRows = useMemo(() => {
    const half = Math.ceil(entries.length / 2);
    return [entries.slice(0, half), entries.slice(half)].filter((row) => row.length > 0);
  }, [entries]);

  const renderCards = (cards: FeatureEntry[]) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((entry, index) => {
        return (
          <Reveal
            key={entry.id}
            // Stagger across the row, then restart — a long
            // section shouldn't end up with a two-second delay
            // on its last card.
            delay={(index % 3) * 70}
          >
            <SpotlightCard className="h-full" hueShift={hueShifts.get(entry.id)}>
              <div className="group/feature flex h-full flex-col p-5">
                <a
                  href={entry.href}
                  className="text-sm font-semibold text-foreground transition-colors group-hover/feature:text-[var(--da-card-accent,var(--da-accent))]"
                >
                  <span className="absolute inset-0" aria-hidden />
                  {entry.title}
                </a>
                <p className="mt-1.5 flex-1 text-xs leading-relaxed text-muted-foreground">
                  {entry.description}
                </p>
              </div>
            </SpotlightCard>
          </Reveal>
        );
      })}
    </div>
  );

  /**
   * Nested items under a category sub-group heading (e.g. AI Judge Decision
   * under Pre-Round Intelligence). Kept as a compact list so the child is an
   * item of that group, not a peer feature card that reads like its own section.
   */
  const renderNestedItems = (cards: FeatureEntry[]) => (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card/60">
      {cards.map((entry) => (
        <li key={entry.id}>
          <a
            href={entry.href}
            className="group/nested flex flex-col gap-0.5 px-4 py-3 transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
            data-testid={`features-nested-${entry.id}`}
          >
            <span className="text-sm font-medium text-foreground transition-colors group-hover/nested:text-[var(--da-accent)]">
              {entry.title}
            </span>
            <span className="text-xs leading-relaxed text-muted-foreground">
              {entry.description}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );

  return (
    <div className={cn("da-features relative min-w-0 max-w-full", className)} data-testid="features-panel">
      {/* `Reveal` renders its hidden state during SSR too, so without this the
          whole page would stay faded out for a reader with JS disabled — the
          reveal never runs to un-hide it. */}
      <noscript>
        <style>{`[data-da-reveal="hidden"]{opacity:1;transform:none}`}</style>
      </noscript>

      <section className="relative overflow-hidden px-4 pt-2 pb-16 sm:px-6 lg:px-8">
        <AuroraBackdrop />

        <div className="mx-auto max-w-6xl">
          {/* Signed-in users' latest docs, flows, rounds and practice debates;
              renders nothing when signed out or when nothing is saved. */}
          <ContinueWork />

          <Reveal>
            <section
              className="mb-10 w-full"
              aria-label="Latest videos"
              aria-busy={latestVideosLoading || undefined}
            >
              <h2 className="sr-only">
                Latest videos
              </h2>
              <Marquee durationSeconds={44}>
                {latestVideosLoading ? (
                  <LatestVideoSkeletons />
                ) : (
                  latestVideos.map((video) => (
                    <a
                      key={video.id}
                      href={video.watchUrl}
                      title={video.title}
                      data-testid="latest-video-tile"
                      className="flex w-[148px] shrink-0 flex-col gap-1 rounded-lg border border-border bg-card p-1.5 text-left hover:bg-accent transition-colors sm:w-[176px]"
                    >
                      <div className="relative aspect-video overflow-hidden rounded-md border border-border bg-muted">
                        <img
                          src={video.thumbnail}
                          alt={video.title}
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover"
                        />
                        <span className="absolute inset-x-0 bottom-1 flex justify-end px-1.5">
                          <span className="rounded bg-black/60 px-1 py-px text-[9px] font-medium text-white sm:text-[10px]">
                            {video.duration}
                          </span>
                        </span>
                      </div>
                      <span className="line-clamp-2 text-xs font-semibold leading-snug text-foreground sm:text-sm">
                        {video.title}
                      </span>
                    </a>
                  ))
                )}
              </Marquee>
            </section>
          </Reveal>

          {latestOutlines.length > 0 ? (
            <Reveal>
              <LatestOutlinesStrip files={latestOutlines} />
            </Reveal>
          ) : null}

          {latestFullDebates.length > 0 ? (
            <Reveal>
              <LatestFullDebatesStrip debates={latestFullDebates} />
            </Reveal>
          ) : null}

          {/* Slogan above the video (never beside or below). Downloads stay under
              the slogan; badges stay under the video. */}
          <div className="mt-4 flex flex-col items-center gap-8 lg:mt-8" data-testid="hero-layout">
          <div className="min-w-0 w-full text-center" data-testid="hero-copy">

          <Reveal delay={80}>
            <h1 className="text-2xl leading-[0.9] font-bold tracking-tighter text-foreground sm:text-3xl lg:text-4xl">
              <span className="da-shimmer-text block whitespace-nowrap">Fiat dream to destiny</span>
              <span className="mt-3 block text-lg leading-snug font-semibold tracking-tight sm:text-xl">
                If AI is humanity's last invention, then the debate on collective consciousness is the final frontier.
              </span>
            </h1>
          </Reveal>

          {/* Under the slogan: the six store buttons (Chrome Web Store, Microsoft, Mac App Store, Linux, App Store, Google Play) in equal cells. Desktop badges come from the same library as the store
              badges, pointed at the direct installers rather than the stores the macOS
              and Windows artwork names. */}
          <Reveal delay={120}>
            <div
              id="downloads"
              className="mx-auto mt-6 flex w-full max-w-2xl scroll-mt-20 flex-col items-center gap-4"
              data-testid="native-downloads"
            >
              <NativeDownloadsRow />
            </div>
          </Reveal>

          {/* Short-domain only (`d.ebate.app`): below the store download buttons.
              Hidden on debate-ai.com via BetaDevelopmentBadge's host gate. */}
          <BetaDevelopmentBadge />

          </div>

          <div
            className="flex w-full min-w-0 flex-col gap-6"
            data-testid="hero-media"
          >
            <div className="w-full min-w-0" data-testid="hero-video">
              <Reveal>
                {/* The README's banner, which doubles as the tour video's poster. */}
                <FeatureVideo />
              </Reveal>
            </div>

            {/* Under the video: homepage badges in README-style rows (see homepage-badges.ts). */}
            <div className="flex flex-col items-center gap-6" data-testid="hero-badges">
              <Reveal delay={340}>
                <div
                  className="flex w-full max-w-full flex-col items-center gap-1.5"
                  data-testid="readme-badges"
                >
                  {HOMEPAGE_BADGE_ROWS.map((row, rowIndex) => (
                    <ReadmeBadgeRow key={rowIndex} row={row} />
                  ))}
                </div>
              </Reveal>
            </div>
          </div>
          </div>

        </div>
      </section>

      {tickerRows.length > 0 ? (
        <section className="relative overflow-hidden py-10" aria-hidden>
          <div className="min-w-0 space-y-3">
            {tickerRows.map((row, index) => (
              <Marquee key={index} durationSeconds={index === 0 ? 48 : 56} reverse={index === 1}>
                {row.map((entry) => (
                  <span
                    key={entry.id}
                    className="da-chip rounded-full border border-border bg-card/70 px-4 py-1.5 text-sm whitespace-nowrap text-muted-foreground"
                  >
                    {entry.title}
                  </span>
                ))}
              </Marquee>
            ))}
          </div>
        </section>
      ) : null}

      {/* Marketing Features section: Untitled UI–style alternating list with
          rounded preview frames, not a dense 4-up SpotlightCard grid. */}
      <section
        id="showcase"
        aria-labelledby="showcase-heading"
        className="mx-auto max-w-6xl px-4 pt-12 pb-24 sm:px-6 lg:px-8"
        data-testid="features-showcase"
      >
        <Reveal>
          <header className="mx-auto mb-16 max-w-xl text-center lg:mx-0 lg:text-left">
            <h2
              id="showcase-heading"
              className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              Workspaces
            </h2>
            <p className="mt-3 text-base leading-relaxed text-pretty text-muted-foreground">
              LEARN, CARDS, FIAT, and REASON — the four product surfaces that make
              up Debate AI.
            </p>
          </header>
        </Reveal>

        <div className="flex flex-col gap-20" data-testid="features-showcase-list">
          {README_SHOWCASE.map((workspace, index) => {
            const reverse = index % 2 === 1;
            return (
              <Reveal key={workspace.name} delay={(index % 2) * 80}>
                <article
                  className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16"
                  data-testid={`showcase-block-${workspace.name.toLowerCase()}`}
                >
                  <div className={cn("min-w-0", reverse && "lg:order-2")}>
                    <h3 className="text-xl font-semibold tracking-tight text-foreground">
                      <a
                        href={workspace.href}
                        className="transition-colors hover:text-[var(--da-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <span aria-hidden="true">{workspace.emoji} </span>
                        {workspace.name}
                      </a>
                    </h3>
                    <p className="mt-2 max-w-md text-sm leading-relaxed text-pretty text-muted-foreground">
                      {workspace.expansion}
                    </p>
                  </div>

                  <a
                    href={workspace.href}
                    aria-label={`Open ${workspace.name}: ${workspace.expansion}`}
                    className={cn(
                      "group/preview relative block min-w-0 overflow-hidden rounded-[20px] bg-muted/40 ring-1 ring-border/70 transition-[box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lg hover:ring-border",
                      reverse && "lg:order-1",
                    )}
                  >
                    <img
                      src={workspace.image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="aspect-[4/3] w-full object-contain p-6 transition-transform duration-500 ease-out group-hover/preview:scale-[1.02] sm:p-8"
                    />
                  </a>
                </article>
              </Reveal>
            );
          })}
        </div>
      </section>

      <section id="catalog" className="mx-auto max-w-6xl px-4 pt-8 pb-24 sm:px-6 lg:px-8">
        <Reveal delay={220}>
          <div className="relative mx-auto mb-10 max-w-xl">
            {/* Above the input, not just before it: the field's own
                `backdrop-blur` paints a layer that would otherwise wash the
                glyph out. */}
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveCategory((current) => (current === CARDS_TAB ? null : current));
              }}
              placeholder="Search features by name, description, route, or keyword…"
              aria-label="Search features"
              className="h-11 rounded-full border-border bg-card/80 pl-10 backdrop-blur-sm"
            />
          </div>
        </Reveal>

        <div
          className={cn(
            tabCount > 1 && "grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8",
          )}
          data-testid="features-layout"
        >
        {tabCount > 1 ? (
          <nav
            aria-label="Feature categories"
            className="min-w-0 lg:sticky lg:top-20"
            data-testid="features-sidebar"
          >
            <div
              role="tablist"
              aria-label="Feature categories"
              onKeyDown={onTabListKeyDown}
              className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-1 lg:overflow-visible lg:rounded-xl lg:border lg:border-border lg:bg-card/60 lg:p-2 lg:pb-2"
            >
              {tabItems.map((item) => {
                const Icon = item.Icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    id={`features-tab-${item.key}`}
                    aria-selected={item.selected}
                    aria-controls={item.controls}
                    tabIndex={item.selected ? 0 : -1}
                    data-state={item.selected ? "active" : "inactive"}
                    onClick={() => setActiveCategory(item.key)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-left text-xs whitespace-nowrap transition-colors lg:w-full lg:rounded-lg lg:border-transparent lg:text-sm",
                      item.selected
                        ? "da-accent-fill border-transparent font-semibold"
                        : "border-border bg-card/70 text-muted-foreground hover:text-foreground lg:bg-transparent lg:hover:bg-accent",
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="lg:min-w-0 lg:flex-1 lg:truncate">{item.label}</span>
                    <span className="tabular-nums opacity-60" data-testid={`features-tab-count-${item.key}`}>
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        ) : null}

        <div className="min-w-0">
        {showCards ? (
          <section
            key={CARDS_TAB}
            id="cards-vision"
            role={tabCount > 1 ? "tabpanel" : undefined}
            aria-labelledby={tabCount > 1 ? `features-tab-${CARDS_TAB}` : undefined}
            aria-label={tabCount > 1 ? undefined : "Mission & Overview"}
            data-testid={`features-tabpanel-${CARDS_TAB}`}
            className="scroll-mt-20"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Reveal>
                <SpotlightCard className="h-full">
                  <div className="h-full p-6">
                    <h3 className="mb-3 text-base font-semibold text-foreground">Overview</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{CARDS_OVERVIEW}</p>
                  </div>
                </SpotlightCard>
              </Reveal>
              <Reveal delay={70}>
                <SpotlightCard className="h-full">
                  <div className="h-full p-6">
                    <h3 className="mb-3 text-base font-semibold text-foreground">Features &amp; Capabilities</h3>
                    <ul className="list-disc space-y-2 pl-4 text-sm leading-relaxed text-muted-foreground">
                      {CARDS_CAPABILITIES.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </SpotlightCard>
              </Reveal>
            </div>

            <ol className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {CARDS_VISION.map((point, index) => (
                <Reveal key={point.title} as="li" delay={(index % 2) * 70}>
                  <SpotlightCard className="h-full" hueShift={cardHueShift(index, hueOffset)}>
                    <div className="h-full p-6">
                      <h3 className="mb-2 text-base font-semibold text-foreground">
                        <span className="mr-2 tabular-nums text-muted-foreground">{index + 1}.</span>
                        {point.title}
                      </h3>
                      {point.paragraphs.map((paragraph) => (
                        <p
                          key={paragraph}
                          className="mt-2 text-sm leading-relaxed text-muted-foreground first:mt-0"
                        >
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  </SpotlightCard>
                </Reveal>
              ))}
            </ol>
          </section>
        ) : !activeSection ? (
          <EmptyState title={`No features match "${query}".`} />
        ) : (
          <section
            key={activeSection.category}
            id={activeSection.category}
            role={tabCount > 1 ? "tabpanel" : undefined}
            aria-labelledby={
              tabCount > 1 ? `features-tab-${activeSection.category}` : undefined
            }
            aria-label={tabCount > 1 ? undefined : activeSection.label}
            data-testid={`features-tabpanel-${activeSection.category}`}
            className="scroll-mt-20"
          >
            {activeSection.ungroupedEntries.length > 0
              ? renderCards(activeSection.ungroupedEntries)
              : null}

            {activeSection.subgroups.map((group) => (
              <div
                key={group.subgroup}
                role="group"
                aria-labelledby={`features-subgroup-${group.subgroup}`}
                data-testid={`features-subgroup-${group.subgroup}`}
                className={cn(activeSection.ungroupedEntries.length > 0 && "mt-10")}
              >
                <h3
                  id={`features-subgroup-${group.subgroup}`}
                  className="text-lg font-semibold tracking-tight text-foreground"
                >
                  {group.label}
                </h3>
                <p className="mt-1 mb-4 text-sm leading-relaxed text-pretty text-muted-foreground">
                  {group.description}
                </p>
                {renderNestedItems(group.entries)}
              </div>
            ))}

            {activeSection.category === "practice" ? (
              <Reveal className="mt-10">
                <div data-testid="outcomes-promo-section">
                  <PracticeOutcomesPromo />
                </div>
              </Reveal>
            ) : null}

            {activeSection.category === "documents" ? (
              <Reveal className="mt-10">
                <DocumentsFolder />
              </Reveal>
            ) : null}
          </section>
        )}
        </div>
        </div>
      </section>
    </div>
  );
}
