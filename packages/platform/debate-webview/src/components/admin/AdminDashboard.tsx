"use client";

import { useCallback, useEffect, useState, type ComponentType } from "react";
import { BarChart3, BookOpen, CreditCard, Database, FileSearch, FileSliders, Film, Mail, Users } from "lucide-react";
import { cn } from "../../ui/lib/utils";
import { Button } from "../../ui/primitives/button";
import { Input } from "../../ui/primitives/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../ui/primitives/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../../ui/primitives/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ui/primitives/tabs";
import { REUSE_CHECK_LOG_RETENTION_DAYS, SourceArticlePanel } from "@debate-ai/research-evidence";
import { isLikelyArticleUrl } from "../../lib/url-detection/article-url";
import { boostPreviewStat } from "../../lib/admin/preview-stats";
import { useAdminPreviewMode } from "../../lib/admin/use-admin-preview-mode";
import { useAdminUserCount } from "../../lib/admin/use-admin-user-count";
import { UserCountBadge } from "./UserCountBadge";
import { CardDuplicateBucketsPanel } from "./data/CardDuplicateBucketsPanel";
import { CardSourceExtractionPanel } from "./data/CardSourceExtractionPanel";
import { CardTextR2Panel } from "./data/CardTextR2Panel";
import { CaselistCmirIndexPanel } from "./data/CaselistCmirIndexPanel";
import { CaselistFullDebatesPanel } from "./data/CaselistFullDebatesPanel";
import { CaselistRankedScrapePanel } from "./data/CaselistRankedScrapePanel";
import { CaselistSyncPanel } from "./data/CaselistSyncPanel";
import { CaselistOpponentCoveragePanel } from "./data/CaselistOpponentCoveragePanel";
import { CaselistTeamSyncPanel } from "./data/CaselistTeamSyncPanel";
import { DbBackupPanel } from "./data/DbBackupPanel";
import { ServiceLoginsPanel } from "./data/ServiceLoginsPanel";
import { SideWinRatesSyncPanel } from "./data/SideWinRatesSyncPanel";
import { HsClassYearSyncPanel } from "./data/HsClassYearSyncPanel";
import { TabroomHistoricalScrapePanel } from "./data/TabroomHistoricalScrapePanel";
import { TabroomRecentCachePanel } from "./data/TabroomRecentCachePanel";
import { FirstRunSiteConfigGate } from "./config/FirstRunSiteConfigGate";
import { SiteConfigPanel } from "./config/SiteConfigPanel";
import { EnvironmentPanel } from "./env/EnvironmentPanel";
import { TableExportPanel } from "./data/TableExportPanel";
import { VideoIndexSheetsPanel } from "./data/VideoIndexSheetsPanel";
import { BuyersPanel } from "./users/BuyersPanel";
import { DeletionRequestsPanel } from "./users/DeletionRequestsPanel";
import { FeedbackPanel } from "./users/FeedbackPanel";
import { TournamentRegistrationsPanel } from "./users/TournamentRegistrationsPanel";
import { ReferenceSuggestionsPanel } from "./docs/ReferenceSuggestionsPanel";
import { DocsEditSuggestionsPanel } from "./docs/DocsEditSuggestionsPanel";
import { SynergySlayerMdxPanel } from "./docs/SynergySlayerMdxPanel";
import { PaperConcertPanel } from "./docs/PaperConcertPanel";
import { AuthorsSharedCitesPanel } from "./docs/AuthorsSharedCitesPanel";
import { AuthorsShortUrlAuditPanel } from "./docs/AuthorsShortUrlAuditPanel";
import { EmailsPanel } from "./users/EmailsPanel";
import { DebateCardParquetUpload } from "./data/DebateCardParquetUpload";
import { DebaterLevelActivityCard } from "./users/DebaterLevelActivityCard";
import { GuestWatchesCard } from "./users/GuestWatchesCard";
import { ModeratorsPanel } from "./users/ModeratorsPanel";
import { OverviewPanel } from "./users/OverviewPanel";
import { SchoolClaimsPanel } from "./users/SchoolClaimsPanel";
import { TopicStartersAdminPanel } from "./topic-starters/TopicStartersAdminPanel";
import { TopicsDiscoveryPanel } from "./topics/TopicsDiscoveryPanel";
import { UsageSummaryTiles } from "./users/UsageSummaryTiles";
import { UsersTable } from "./users/UsersTable";
import {
  ClosingSpeechSummariesPanel,
  DetectSpeechesBatchPanel,
  IncompleteVideosPanel,
  RoundQueuePanel,
  SpeechAnalysisPanel,
  VideoLibraryTable,
  WatchAiPrecomputePanel,
  RoundFlowPanel,
  VideoReportsPanel,
  YoutubeSyncPanel,
} from "@debate-ai/videos-admin";

interface Overview { stats: { users: number; sessions: number; files: number; publishedVideos: number; stagedVideos: number }; recentUsers: Array<{ id: string; name: string; email: string; image: string | null; createdAt: string; isAnonymous: boolean }>; }

/**
 * The admin page. Admins (ADMIN_EMAIL / ADMIN_EMAILS) see everything;
 * moderators see only the content sections — under Videos the video library,
 * video reports, the round-video queue and the YouTube channel sync (the round
 * resync and the subscribed channels), under Debate cards Topic starters,
 * Reference text and Docs edits, plus, under Users, school
 * claims — the only part of Users a moderator sees.
 */
type AdminTabKey = "overview" | "users" | "library" | "incomplete" | "queue" | "topic-starters" | "topics" | "speech-ai" | "youtube" | "sources" | "duplicates" | "imports" | "url-detection" | "backups" | "video-sheets" | "emails" | "buyers" | "deletion-requests" | "feedback" | "tournament-registrations" | "reference-text" | "docs-edits" | "synergy-mdx" | "paper-concert" | "authors-url-audit" | "authors-shared-cites" | "school-directory" | "service-logins" | "environment" | "site" | "stripe" | "api-limits" | "rate-limits" | "tournaments";
type AdminSectionKey = "overview" | "videos" | "cards" | "customers" | "school-directory" | "backups" | "config" | "users" | "emails" | "tournaments";

interface AdminTab {
  key: AdminTabKey;
  name: string;
  description: string;
  /** Hidden from moderators, whose APIs would refuse these panels anyway. */
  adminOnly: boolean;
  /** What moderators read instead, for a tab they see only part of. */
  moderatorDescription?: string;
}

type AdminGroupKey = "debate" | "site";

const ADMIN_GROUPS: Array<{ key: AdminGroupKey; name: string }> = [
  { key: "debate", name: "Debate specifics" },
  { key: "site", name: "General site admin" },
];

interface AdminSection {
  key: AdminSectionKey;
  name: string;
  group: AdminGroupKey;
  icon: ComponentType<{ size?: number }>;
  /** One tab renders the panel directly; two or more get an internal tab bar. */
  tabs: AdminTab[];
}

// Sidebar sections, in the order they appear under their group heading —
// laid out like the settings sidebar. Small, related panels share a section and switch with internal
// tabs. The active tab is mirrored into the URL hash (/admin#cards or
// /admin#videos/incomplete) so it can be linked to and survives a reload.
const ADMIN_SECTIONS: AdminSection[] = [
  {
    key: "overview",
    name: "Overview",
    // Usage tiles + Amplitude are product metrics, not generic site plumbing —
    // keep them with Videos / Debate cards / Customers.
    group: "debate",
    icon: BarChart3,
    tabs: [
      {
        key: "overview",
        name: "Overview",
        description: "Site-wide usage totals and daily active users from Amplitude",
        adminOnly: true,
      },
    ],
  },
  {
    key: "videos",
    name: "Videos",
    group: "debate",
    icon: Film,
    tabs: [
      { key: "queue", name: "Round queue", description: "Queued debate rounds waiting to be published", adminOnly: false },
      { key: "library", name: "Video library", description: "Edit the published video library and review video reports", adminOnly: false },
      { key: "incomplete", name: "Incomplete videos", description: "Videos missing details like the tournament, teams, winner or arguments, with auto-fill for one or all of them", adminOnly: false },
      { key: "youtube", name: "YouTube sync", description: "Channel scans, view counts, video seeding and stacked playlists", adminOnly: false },
      { key: "speech-ai", name: "Speech AI", description: "Hourly round flows (the newest round's last four speech summaries and flow chart, one round an hour), detect speeches on every round (newest first), detect and summarize each round's last two closing speeches (newest first), pre-generate every round's watch page summaries and alternatives for its last three speeches, and split transcripts into speeches with a summary and an alternative for each", adminOnly: true },
    ],
  },
  {
    key: "cards",
    name: "Debate cards",
    group: "debate",
    icon: FileSearch,
    tabs: [
      { key: "duplicates", name: "Duplicates", description: "Scan the library for near-duplicate cuts (same body, different highlighting or summary tags) and share a bucket id without changing read counts", adminOnly: true },
      { key: "sources", name: "Card sources", description: "Original source text, citation URLs and the reuse-check log", adminOnly: true },
      { key: "url-detection", name: "URL Detection", description: "View URLs detected by the browser extension from pages users visit", adminOnly: true },
      { key: "imports", name: "Imports", description: "Parquet shards, openCaselist scrape, Tabroom history, Aff/Neg/Elim win-rate sync, HS class-year inference, full-debate reconstruct and card import", adminOnly: true },
      { key: "service-logins", name: "Service logins", description: "The Tabroom and openCaselist accounts the site signs in as: saved encrypted, signed in again only when a session is rejected", adminOnly: true },
      { key: "topic-starters", name: "Topic starters", description: "The public topic starter files, readers' edits and submissions waiting on approval, and the openCaselist sync", adminOnly: false },
      { key: "topics", name: "Topics", description: "Find newly released LD, PF and Policy resolutions (HS and college) with QwkSearch + LLM research, then approve them into the live /topics catalog", adminOnly: true },
      { key: "reference-text", name: "Reference text", description: "Card text readers suggested for journal References entries with a red X or an ellipsis, to approve, dismiss or delete", adminOnly: false },
      { key: "docs-edits", name: "Docs edits", description: "Page text readers suggested from the docs toolbar Edit button, to approve, dismiss or delete", adminOnly: false },
      { key: "synergy-mdx", name: "Synergy MDX", description: "Synergy Slayer journal pages stored in SQL and compiled at request time — seed, edit or delete", adminOnly: false },
      { key: "paper-concert", name: "Paper concert", description: "Google Doc paper URLs: check for updated text, scrape with QwkSearch, and publish MDX sections with RefDoc references", adminOnly: false },
      { key: "authors-url-audit", name: "Authors URL audit", description: "Extracted author citations: short URLs (TinyURL, Bitly…), validity, books vs has-URL vs no-URL, and find missing links", adminOnly: false },
      { key: "authors-shared-cites", name: "Authors Shared Cites", description: "Journal References from the authors snapshot loaded into Shared Cites (debate_cards) for card search", adminOnly: false },
    ],
  },
  {
    key: "customers",
    name: "Customers",
    group: "debate",
    icon: CreditCard,
    tabs: [
      { key: "buyers", name: "Buyers", description: "Users who bought a plan, topped up their wallet or bought files, with subscription status and totals", adminOnly: true },
      { key: "deletion-requests", name: "Deletion requests", description: "Data deletion requests filed from Settings → Privacy: work them, then mark each done or declined", adminOnly: true },
      { key: "feedback", name: "Feedback", description: "Messages sent from the Feedback button in the Settings footer (one per sender an hour)", adminOnly: true },
      {
        key: "tournament-registrations",
        name: "Tournament registrations",
        description: "Interest sign-ups from the Register button on tournament pages (Debate AI database)",
        adminOnly: true,
      },
    ],
  },
  {
    key: "users",
    name: "Users",
    group: "site",
    icon: Users,
    tabs: [
      {
        key: "users",
        name: "Users",
        description: "Accounts, usage, Debater Level activity counts, the moderators who can edit content and school claims waiting on review",
        moderatorDescription: "Coaches and administrators claiming a school's page, waiting on review",
        adminOnly: false,
      },
    ],
  },
  {
    key: "emails",
    name: "Emails",
    group: "site",
    icon: Mail,
    tabs: [
      { key: "emails", name: "Emails", description: "Previews of the welcome, invite, coach and digest emails, the monthly digest schedule, saved recipient lists, and composing and sending to a list", adminOnly: true },
    ],
  },
  {
    key: "config",
    name: "Config",
    group: "site",
    icon: FileSliders,
    tabs: [
      { key: "environment", name: "Environment", description: "The Cloudflare Worker's environment variables and secrets: connect API tokens, edit with a reviewed diff, then rebuild from GitHub", adminOnly: true },
      { key: "site", name: "Site", description: "Read-only: the site name, domain and support email, with the file or environment variable each comes from", adminOnly: true },
      { key: "stripe", name: "Stripe", description: "Read-only: the Stripe Payment Links for each plan and wallet top-up, and whether the webhook keys are set", adminOnly: true },
      { key: "api-limits", name: "API limits", description: "Read-only: what each plan may use per day, and the other per-account caps", adminOnly: true },
      { key: "rate-limits", name: "Rate limits", description: "Read-only: how often one sender may submit feedback, reference suggestions or docs edit suggestions, and the busy-database retry delay", adminOnly: true },
    ],
  },
  {
    key: "backups",
    name: "Backups",
    group: "site",
    icon: Database,
    tabs: [
      { key: "backups", name: "Backups & exports", description: "Export tables like videos, teams and tournament records as CSV/JSON, and SQL dumps — download or store in R2", adminOnly: true },
      {
        key: "video-sheets",
        name: "Video Sheets",
        description: "Push the video library index into a Google Sheets workbook — worksheets per debate format and lecture feature shelf",
        adminOnly: true,
      },
    ],
  },
];

/**
 * What /admin opens on for full admins: Overview (usage totals + Amplitude).
 * Moderators never see Overview; their shell falls back to the round-video
 * queue via {@link moderatorDefaultTab}.
 */
const DEFAULT_TAB: AdminTabKey = "overview";
const MODERATOR_DEFAULT_TAB: AdminTabKey = "queue";

function initialAdminTab(isAdmin: boolean): AdminTabKey {
  return isAdmin ? DEFAULT_TAB : MODERATOR_DEFAULT_TAB;
}

const ALL_ADMIN_TABS = ADMIN_SECTIONS.flatMap((section) => section.tabs);

// School claims used to be its own section; its old links (/admin#schools,
// /admin#school-claims) now open Users and scroll down to the claims card.
const SCHOOL_CLAIMS_ANCHOR = "school-claims";
const LEGACY_TAB_HASHES: Record<string, { tab: AdminTabKey; anchor: string }> = {
  schools: { tab: "users", anchor: SCHOOL_CLAIMS_ANCHOR },
  [SCHOOL_CLAIMS_ANCHOR]: { tab: "users", anchor: SCHOOL_CLAIMS_ANCHOR },
};

function sectionOfTab(key: AdminTabKey): AdminSection {
  return ADMIN_SECTIONS.find((section) => section.tabs.some((tab) => tab.key === key))!;
}

/**
 * `#videos/incomplete` names a section and a tab. Every section and tab
 * used to be its own sidebar entry, so the old single-key links keep working:
 * `#incomplete` opens that tab inside Videos, `#cards` and the other section
 * keys open the section's first tab.
 */
function parseAdminHash(hash: string): AdminTabKey | null {
  // Old Settings section hashes — Environment moved under Config, Backups
  // became its own section, Service logins live under Debate cards.
  if (hash === "settings/service-logins") return "service-logins";
  if (hash === "settings" || hash === "settings/environment") return "environment";
  if (hash === "settings/backups") return "backups";
  // Content used to be its own sidebar section; keep old /admin#content/… links.
  if (hash === "content" || hash.startsWith("content/")) {
    const tabKey = hash.slice("content/".length);
    if (!tabKey || hash === "content") return "topic-starters";
    return ALL_ADMIN_TABS.find((candidate) => candidate.key === tabKey)?.key ?? "topic-starters";
  }
  const [first, second] = hash.split("/");
  if (second) {
    const section = ADMIN_SECTIONS.find((candidate) => candidate.key === first);
    if (!section) return null;
    // Unknown tab under a known section → that section's first tab (e.g. #videos/buyers → queue).
    return section.tabs.find((tab) => tab.key === second)?.key ?? section.tabs[0].key;
  }
  const tab = ALL_ADMIN_TABS.find((candidate) => candidate.key === first);
  if (tab) return tab.key;
  return ADMIN_SECTIONS.find((candidate) => candidate.key === first)?.tabs[0].key ?? null;
}

/** The hash a tab is linked by: single-tab sections stay a bare `#key`. */
function adminTabHash(key: AdminTabKey): string {
  const section = sectionOfTab(key);
  return section.tabs.length === 1 ? section.key : `${section.key}/${key}`;
}

export function AdminDashboard({ isAdmin = true }: { isAdmin?: boolean }) {
  const [isPurgingReuseLog, setIsPurgingReuseLog] = useState(false);
  const [reuseLogPurgeResult, setReuseLogPurgeResult] = useState<string | null>(null);
  const [reuseLogPurgeError, setReuseLogPurgeError] = useState<string | null>(null);
  const [isValidatingUrls, setIsValidatingUrls] = useState(false);
  const [urlValidationResult, setUrlValidationResult] = useState<string | null>(null);
  const [urlValidationError, setUrlValidationError] = useState<string | null>(null);
  const [urlValidationProgress, setUrlValidationProgress] = useState<{ checked: number; valid: number; invalid: number; errors: number; done: boolean } | null>(null);
  const [isExtractingUrls, setIsExtractingUrls] = useState(false);
  const [urlExtractionError, setUrlExtractionError] = useState<string | null>(null);
  const [urlExtractionProgress, setUrlExtractionProgress] = useState<{ processed: number; withUrl: number; updated: number; demoUrls: string[]; done: boolean } | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTabKey>(() => initialAdminTab(isAdmin));
  const [isLoadingUrlDetection, setIsLoadingUrlDetection] = useState(false);
  const [urlDetectionStats, setUrlDetectionStats] = useState<{
    totalUrls: number;
    uniqueUsers: number;
    totalVisits: number;
    topUrls: Array<{ url: string; title: string | null; visitCount: number; lastVisitedAt: number; userEmail?: string | null }>;
    periodDays: number;
  } | null>(null);
  const [urlDetectionUrls, setUrlDetectionUrls] = useState<Array<{
    id: number;
    userId: string;
    url: string;
    normalizedUrl: string;
    title: string | null;
    favicon: string | null;
    visitCount: number;
    lastVisitedAt: number;
    createdAt: number;
    userName: string | null;
    userEmail: string | null;
  }>>([]);
  const [urlDetectionTotal, setUrlDetectionTotal] = useState(0);
  const [urlDetectionPage, setUrlDetectionPage] = useState(0);
  const [urlDetectionSearch, setUrlDetectionSearch] = useState("");
  const [urlDetectionUserFilter, setUrlDetectionUserFilter] = useState("");
  const [urlDetectionError, setUrlDetectionError] = useState<string | null>(null);
  const [urlDetectionPeriodDays, setUrlDetectionPeriodDays] = useState(30);
  const [readerUrl, setReaderUrl] = useState<string | null>(null);
  // A card to scroll to once its section renders (set by an old section link).
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);

  // Open the section named in the URL hash, and follow later hash changes.
  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.slice(1);
      const tab = parseAdminHash(hash);
      if (tab) {
        setActiveTab(tab);
        return;
      }
      const legacy = LEGACY_TAB_HASHES[hash];
      if (legacy) {
        setActiveTab(legacy.tab);
        setPendingAnchor(legacy.anchor);
      }
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const hash = `#${adminTabHash(activeTab)}`;
    if (url.hash === hash) return;
    url.hash = hash;
    window.history.replaceState(null, "", url);
  }, [activeTab]);

  useEffect(() => {
    if (!pendingAnchor) return;
    const el = document.getElementById(pendingAnchor);
    if (!el) return;
    el.scrollIntoView?.({ block: "start" });
    setPendingAnchor(null);
  }, [pendingAnchor, activeTab]);

  const handlePurgeReuseCheckLog = async () => {
    setIsPurgingReuseLog(true);
    setReuseLogPurgeError(null);
    setReuseLogPurgeResult(null);
    try {
      const res = await fetch("/api/admin/evidence-reuse-check-log/purge", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.details || data?.error || "Purge failed");
      setReuseLogPurgeResult(
        data.purgedCount === 0
          ? "No expired rows to purge."
          : `Purged ${data.purgedCount} row${data.purgedCount === 1 ? "" : "s"} older than the retention window.`,
      );
    } catch (error) {
      setReuseLogPurgeError((error as Error).message);
    } finally {
      setIsPurgingReuseLog(false);
    }
  };

  const handleValidateUrls = async () => {
    setIsValidatingUrls(true);
    setUrlValidationError(null);
    setUrlValidationResult(null);
    setUrlValidationProgress({ checked: 0, valid: 0, invalid: 0, errors: 0, done: false });
    try {
      let afterId = 0;
      let totalChecked = 0;
      let totalValid = 0;
      let totalInvalid = 0;
      let totalErrors = 0;
      let done = false;

      while (!done) {
           const res = await fetch("/api/admin/debate-cards/validate-urls", {
           method: "POST",
           headers: { "Content-Type": "application/json" },
           body: JSON.stringify({ afterId, limit: 100, timeoutMs: 8000 }),
         });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.details || data?.error || "URL validation failed");

        totalChecked += data.checked;
        totalValid += data.valid;
        totalInvalid += data.invalid;
        totalErrors += data.errors;

        setUrlValidationProgress({
          checked: totalChecked,
          valid: totalValid,
          invalid: totalInvalid,
          errors: totalErrors,
          done: data.done,
        });

        afterId = data.nextAfterId;
        done = data.done;

        // Small delay to avoid overwhelming the server
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      setUrlValidationResult(
        `Checked ${totalChecked.toLocaleString()} cards with URLs: ${totalValid.toLocaleString()} valid, ${totalInvalid.toLocaleString()} invalid, ${totalErrors.toLocaleString()} errors.`,
      );
    } catch (error) {
      setUrlValidationError((error as Error).message);
    } finally {
      setIsValidatingUrls(false);
      setUrlValidationProgress((prev) => prev ? { ...prev, done: true } : null);
    }
  };

  const handleExtractUrls = async () => {
    setIsExtractingUrls(true);
    setUrlExtractionError(null);
    setUrlExtractionProgress({ processed: 0, withUrl: 0, updated: 0, demoUrls: [], done: false });
    try {
      let afterId = 0;
      let processed = 0;
      let withUrl = 0;
      let updated = 0;
      let done = false;
      // Sample URLs accumulate across pages, capped to the same count the
      // route returns per page — see DEMO_URL_COUNT in
      // app/api/admin/debate-cards/extract-urls/route.ts.
      let demoUrls: string[] = [];

      while (!done) {
        const res = await fetch("/api/admin/debate-cards/extract-urls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ afterId, limit: 100 }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.details || data?.error || "URL extraction failed");

        processed += data.processed;
        withUrl += data.withUrl;
        updated += data.updated;
        afterId = data.nextAfterId;
        done = data.done;
        if (demoUrls.length < 10) demoUrls = [...demoUrls, ...data.demoUrls].slice(0, 10);
        setUrlExtractionProgress({ processed, withUrl, updated, demoUrls, done });
      }
    } catch (error) {
      setUrlExtractionError((error as Error).message);
    } finally {
      setIsExtractingUrls(false);
      setUrlExtractionProgress((prev) => (prev ? { ...prev, done: true } : null));
    }
  };

  const loadUrlDetectionStats = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/url-detection/stats?sinceDays=${urlDetectionPeriodDays}`);
      if (!res.ok) throw new Error(`Request failed: ${res.status}`);
      const data = await res.json();
      setUrlDetectionStats(data);
    } catch (error) {
      console.error("Failed to load URL detection stats:", error);
    }
  }, [urlDetectionPeriodDays]);

  const loadUrlDetectionUrls = useCallback(async (page = 0) => {
    setIsLoadingUrlDetection(true);
    setUrlDetectionError(null);
    try {
      const params = new URLSearchParams({
        limit: "50",
        offset: String(page * 50),
      });
      if (urlDetectionSearch) params.set("search", urlDetectionSearch);
      if (urlDetectionUserFilter) params.set("userId", urlDetectionUserFilter);
      if (urlDetectionPeriodDays) params.set("sinceDays", String(urlDetectionPeriodDays));

      const res = await fetch(`/api/admin/url-detection?${params.toString()}`);
      if (!res.ok) throw new Error(`Request failed: ${res.status}`);
      const data = await res.json();
      setUrlDetectionUrls(data.urls);
      setUrlDetectionTotal(data.total);
      setUrlDetectionPage(page);
    } catch (error) {
      setUrlDetectionError((error as Error).message);
    } finally {
      setIsLoadingUrlDetection(false);
    }
  }, [urlDetectionSearch, urlDetectionUserFilter, urlDetectionPeriodDays]);

  useEffect(() => {
    if (activeTab === "url-detection") {
      loadUrlDetectionStats();
      loadUrlDetectionUrls(0);
    }
  }, [activeTab, loadUrlDetectionStats, loadUrlDetectionUrls]);

  const preview = useAdminPreviewMode();
  const rawUserCount = useAdminUserCount(isAdmin);
  const userCount =
    rawUserCount === null ? null : boostPreviewStat(rawUserCount, preview);
  const visibleSections = ADMIN_SECTIONS.map((section) => ({
    ...section,
    tabs: section.tabs.filter((tab) => isAdmin || !tab.adminOnly),
  })).filter((section) => section.tabs.length > 0);
  const visibleGroups = ADMIN_GROUPS.map((group) => ({
    ...group,
    sections: visibleSections.filter((section) => section.group === group.key),
  })).filter((group) => group.sections.length > 0);
  const fallbackTab = initialAdminTab(isAdmin);
  const currentSection =
    visibleSections.find((section) => section.tabs.some((tab) => tab.key === activeTab)) ??
    visibleSections.find((section) => section.tabs.some((tab) => tab.key === fallbackTab)) ??
    visibleSections[0];
  const currentTab = currentSection.tabs.find((tab) => tab.key === activeTab) ?? currentSection.tabs[0];

  const renderTab = (key: AdminTabKey) => (
    <>
      {key === "overview" && isAdmin && <OverviewPanel />}

      {key === "users" && (
        <>
          {isAdmin && (
            <>
              <UsageSummaryTiles />

              <DebaterLevelActivityCard />

              <UsersTable />

              <GuestWatchesCard />

              <ModeratorsPanel />
            </>
          )}

          <div id={SCHOOL_CLAIMS_ANCHOR} className="scroll-mt-6">
            <SchoolClaimsPanel />
          </div>
        </>
      )}

      {key === "speech-ai" && (
        <>
          <RoundFlowPanel />
          <DetectSpeechesBatchPanel />
          <ClosingSpeechSummariesPanel />
          <WatchAiPrecomputePanel />
          <SpeechAnalysisPanel />
        </>
      )}

      {key === "site" && <SiteConfigPanel part="site" />}
      {key === "stripe" && <SiteConfigPanel part="stripe" />}
      {key === "api-limits" && <SiteConfigPanel part="api-limits" />}
      {key === "rate-limits" && <SiteConfigPanel part="rate-limits" />}

      {key === "emails" && <EmailsPanel />}

      {key === "buyers" && <BuyersPanel />}


      {key === "deletion-requests" && <DeletionRequestsPanel />}
      {key === "feedback" && <FeedbackPanel />}
      {key === "tournament-registrations" && <TournamentRegistrationsPanel />}

      {key === "reference-text" && <ReferenceSuggestionsPanel />}
      {key === "docs-edits" && <DocsEditSuggestionsPanel />}
      {key === "synergy-mdx" && <SynergySlayerMdxPanel />}
      {key === "paper-concert" && <PaperConcertPanel />}
      {key === "authors-url-audit" && <AuthorsShortUrlAuditPanel />}
      {key === "authors-shared-cites" && <AuthorsSharedCitesPanel />}

      {key === "library" && (
        <>
          <VideoLibraryTable />

          <VideoReportsPanel />
        </>
      )}

      {key === "incomplete" && <IncompleteVideosPanel />}

      {key === "queue" && <RoundQueuePanel />}

      {key === "youtube" && <YoutubeSyncPanel isAdmin={isAdmin} />}

      {key === "duplicates" && <CardDuplicateBucketsPanel />}

      {key === "sources" && (
        <>
          <CardSourceExtractionPanel />

          <CardTextR2Panel />

          <Card>
            <CardHeader>
              <CardTitle>Extract debate card source URLs</CardTitle>
              <CardDescription>
                Runs the debate-card parser over the citation of every card in the library and
                stores the source URL it finds in the <code>debate_cards.source_url</code> column,
                refreshing the on-page reuse check at the same time. New imports fill the column
                as they land; use this to backfill cards imported before it existed. Safe to
                re-run — only cards whose URL changed are written.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <Button onClick={handleExtractUrls} disabled={isExtractingUrls} variant="outline">
                  {isExtractingUrls ? "Extracting…" : "Extract URLs"}
                </Button>
             {urlExtractionProgress && (
                   <span className="text-muted-foreground text-sm">
                     Parsed {urlExtractionProgress.processed.toLocaleString()} cards —{" "}
                     {urlExtractionProgress.withUrl.toLocaleString()} with a URL,{" "}
                     {urlExtractionProgress.updated.toLocaleString()} updated
                     {urlExtractionProgress.done ? " (done)" : "…"}
                   </span>
                 )}
                 {urlExtractionProgress && urlExtractionProgress.demoUrls.length > 0 && (
                   <div className="mt-2 flex flex-col gap-1">
                     <span className="text-muted-foreground text-xs font-medium">Sample URLs found:</span>
                     <div className="flex flex-wrap gap-2">
                       {urlExtractionProgress.demoUrls.map((url, index) => (
                         <a
                           key={index}
                           href={url}
                           target="_blank"
                           rel="noopener noreferrer"
                           className="text-xs text-muted-foreground hover:text-foreground hover:underline truncate max-w-full"
                         >
                           {url}
                         </a>
                       ))}
                     </div>
                   </div>
                 )}
              </div>
              {urlExtractionError && <p className="text-destructive text-sm">{urlExtractionError}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Validate debate card URLs</CardTitle>
              <CardDescription>
                Rechecks the source URL stored on each card — the one extracted above — with an HTTP
                HEAD request. Reports which URLs are still accessible (2xx), which return errors
                (4xx/5xx), and which time out or fail. Cards with no stored URL are skipped, so run
                the extraction first. Each card's result is saved, and the card search shows it as a
                status icon on the card's source link. Processes cards in batches of 100; a full corpus
                can take several minutes.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <Button onClick={handleValidateUrls} disabled={isValidatingUrls} variant="outline">
                  {isValidatingUrls ? "Validating…" : "Validate URLs"}
                </Button>
                {urlValidationProgress && (
                  <span className="text-muted-foreground text-sm">
                    Checked {urlValidationProgress.checked.toLocaleString()} —{" "}
                    {urlValidationProgress.valid.toLocaleString()} valid,{" "}
                    {urlValidationProgress.invalid.toLocaleString()} invalid,{" "}
                    {urlValidationProgress.errors.toLocaleString()} errors
                    {urlValidationProgress.done ? " (done)" : "…"}
                  </span>
                )}
              </div>
              {urlValidationResult && <span className="text-muted-foreground text-sm">{urlValidationResult}</span>}
              {urlValidationError && <p className="text-destructive text-sm">{urlValidationError}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Reuse-check log retention</CardTitle>
              <CardDescription>
                Purges reuse-check log rows older than {REUSE_CHECK_LOG_RETENTION_DAYS} days. Runs
                automatically every week; use this to apply it right away instead of waiting for the
                next run.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <Button onClick={handlePurgeReuseCheckLog} disabled={isPurgingReuseLog} variant="outline">
                  {isPurgingReuseLog ? "Purging…" : "Purge old entries now"}
                </Button>
                {reuseLogPurgeResult && (
                  <span className="text-muted-foreground text-sm">{reuseLogPurgeResult}</span>
                )}
              </div>
              {reuseLogPurgeError && <p className="text-destructive text-sm">{reuseLogPurgeError}</p>}
            </CardContent>
          </Card>
        </>
      )}

      {key === "url-detection" && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>URL Detection Statistics</CardTitle>
              <CardDescription>
                Summary of URLs detected by the browser extension from pages users visit over the last{" "}
                {urlDetectionPeriodDays} days.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <Select value={String(urlDetectionPeriodDays)} onValueChange={(v) => setUrlDetectionPeriodDays(Number(v))}>
                  <SelectTrigger className="w-[160px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem key="7" value="7">Last 7 days</SelectItem>
                    <SelectItem key="30" value="30">Last 30 days</SelectItem>
                    <SelectItem key="90" value="90">Last 90 days</SelectItem>
                    <SelectItem key="365" value="365">Last year</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" onClick={loadUrlDetectionStats} disabled={isLoadingUrlDetection}>
                  {isLoadingUrlDetection ? "Loading…" : "Refresh stats"}
                </Button>
              </div>
              {urlDetectionStats && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                  <div className="rounded-lg border p-4">
                    <p className="text-3xl font-bold">{urlDetectionStats.totalUrls.toLocaleString()}</p>
                    <p className="text-muted-foreground text-sm">Unique URLs</p>
                  </div>
                  <div className="rounded-lg border p-4">
                    <p className="text-3xl font-bold">{urlDetectionStats.uniqueUsers.toLocaleString()}</p>
                    <p className="text-muted-foreground text-sm">Unique Users</p>
                  </div>
                  <div className="rounded-lg border p-4">
                    <p className="text-3xl font-bold">{urlDetectionStats.totalVisits.toLocaleString()}</p>
                    <p className="text-muted-foreground text-sm">Total Visits</p>
                  </div>
                  <div className="rounded-lg border p-4">
                    <p className="text-3xl font-bold">{urlDetectionStats.topUrls.length}</p>
                    <p className="text-muted-foreground text-sm">Top URLs shown</p>
                  </div>
                </div>
              )}
              {urlDetectionStats?.topUrls.length && (
                <div className="rounded-lg border p-4">
                  <h4 className="font-medium mb-3">Most Visited URLs</h4>
                  <ul className="space-y-2">
                    {urlDetectionStats.topUrls.map((item, index) => (
                      <li key={index} className="flex items-start gap-2 text-sm">
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <a href={item.url} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">
                            {item.title || item.url}
                          </a>
                          <span className="text-muted-foreground">
                            {item.visitCount.toLocaleString()} visits • Last: {new Date(item.lastVisitedAt).toLocaleDateString()}
                            {item.userEmail && <> • Checked by {item.userEmail}</>}
                          </span>
                        </div>
                        {isLikelyArticleUrl(item.url) && (
                          <Button variant="outline" size="sm" onClick={() => setReaderUrl(item.url)} title="Open in reader mode">
                            <BookOpen /> Reader
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Detected URLs</CardTitle>
              <CardDescription>
                All URLs detected by the extension, paginated. Use search to filter by URL or title.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  placeholder="Search URL or title…"
                  value={urlDetectionSearch}
                  onChange={(e) => setUrlDetectionSearch(e.target.value)}
                  className="w-[300px]"
                />
                <Input
                  placeholder="Filter by user ID or email…"
                  value={urlDetectionUserFilter}
                  onChange={(e) => setUrlDetectionUserFilter(e.target.value)}
                  className="w-[200px]"
                />
                <Button variant="outline" onClick={() => loadUrlDetectionUrls(0)} disabled={isLoadingUrlDetection}>
                  {isLoadingUrlDetection ? "Loading…" : "Search"}
                </Button>
              </div>
              {urlDetectionError && <p className="text-destructive text-sm">{urlDetectionError}</p>}
              {isLoadingUrlDetection && urlDetectionUrls.length === 0 && (
                <p className="text-muted-foreground text-sm">Loading…</p>
              )}
              {!isLoadingUrlDetection && urlDetectionUrls.length === 0 && (
                <p className="text-muted-foreground text-sm">No URLs found.</p>
              )}
              {urlDetectionUrls.length > 0 && (
                <div className="rounded-lg border overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="px-3 py-2 text-left">URL</th>
                        <th className="px-3 py-2 text-left">Checked by</th>
                        <th className="px-3 py-2 text-right">Visits</th>
                        <th className="px-3 py-2 text-left">Last Visited</th>
                        <th className="px-3 py-2 text-left">First Seen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {urlDetectionUrls.map((item) => (
                        <tr key={item.id} className="border-t hover:bg-accent">
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <a href={item.url} target="_blank" rel="noopener noreferrer" className="truncate block max-w-xs hover:underline">
                                {item.title || item.url}
                              </a>
                              {isLikelyArticleUrl(item.url) && (
                                <Button variant="ghost" size="icon-sm" onClick={() => setReaderUrl(item.url)} title="Open in reader mode" aria-label="Open in reader mode">
                                  <BookOpen />
                                </Button>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-col">
                              <span>{item.userEmail || item.userName || item.userId}</span>
                              {item.userEmail && item.userName && (
                                <span className="text-muted-foreground text-xs">{item.userName}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">{item.visitCount.toLocaleString()}</td>
                          <td className="px-3 py-2">{new Date(item.lastVisitedAt).toLocaleString()}</td>
                          <td className="px-3 py-2">{new Date(item.createdAt).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {urlDetectionTotal > (urlDetectionPage + 1) * 50 && (
                <div className="flex justify-center">
                  <Button variant="outline" onClick={() => loadUrlDetectionUrls(urlDetectionPage + 1)} disabled={isLoadingUrlDetection}>
                    Load more ({urlDetectionUrls.length} of {urlDetectionTotal.toLocaleString()})
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {readerUrl && (
            <aside className="fixed inset-y-0 right-0 z-50 w-full border-l shadow-xl sm:w-[min(42rem,100vw)]">
              <SourceArticlePanel key={readerUrl} url={readerUrl} onClose={() => setReaderUrl(null)} />
            </aside>
          )}
        </>
      )}

      {key === "topic-starters" && <TopicStartersAdminPanel canUpload={isAdmin} />}

      {key === "topics" && <TopicsDiscoveryPanel />}

      {key === "imports" && (
        <>
          <DebateCardParquetUpload />

          <CaselistSyncPanel />

          <CaselistTeamSyncPanel />

          <CaselistRankedScrapePanel />

          <CaselistOpponentCoveragePanel />

          <CaselistFullDebatesPanel />

          <CaselistCmirIndexPanel />

          <TabroomHistoricalScrapePanel />
          <TabroomRecentCachePanel />

          <SideWinRatesSyncPanel />

          <HsClassYearSyncPanel />
        </>
      )}

      {key === "service-logins" && <ServiceLoginsPanel />}

      {key === "environment" && <EnvironmentPanel />}

      {key === "backups" && (
        <>
          <TableExportPanel />

          <DbBackupPanel />
        </>
      )}

      {key === "video-sheets" && <VideoIndexSheetsPanel />}
    </>
  );

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-7xl flex-col gap-6 px-4 py-10 lg:flex-row lg:gap-8">
      {isAdmin && <FirstRunSiteConfigGate />}
      <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-6 lg:w-[220px] lg:shrink-0 lg:self-start">
        {/* Narrow screens get a dropdown, as the settings sidebar does. */}
        <div className="lg:hidden">
          <Select value={currentSection.key} onValueChange={(value) => setActiveTab(visibleSections.find((section) => section.key === value)!.tabs[0].key)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {visibleGroups.map((group) => (
                <SelectGroup key={group.key}>
                  <SelectLabel>{group.name}</SelectLabel>
                  {group.sections.map((section) => (
                    <SelectItem key={section.key} value={section.key}>
                      {section.name}
                      {section.key === "users" && userCount !== null ? ` (${userCount.toLocaleString()})` : ""}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
        <nav className="hidden flex-col gap-4 lg:flex" aria-label="Admin sections">
          {visibleGroups.map((group) => (
            <div key={group.key} role="group" aria-labelledby={`admin-group-${group.key}`} className="flex flex-col gap-1">
              <div id={`admin-group-${group.key}`} className="text-muted-foreground px-2 text-xs font-medium uppercase tracking-wide">
                {group.name}
              </div>
              {group.sections.map((section) => (
                <button
                  key={section.key}
                  type="button"
                  aria-current={section.key === currentSection.key ? "page" : undefined}
                  className={cn(
                    "flex w-full flex-row items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition duration-200 hover:bg-accent active:scale-95",
                    section.key === currentSection.key ? "bg-accent text-foreground" : "text-muted-foreground",
                  )}
                  onClick={() => setActiveTab(section.tabs[0].key)}
                >
                  <section.icon size={17} />
                  <span>{section.name}</span>
                  {section.key === "users" && <UserCountBadge count={userCount} className="ml-auto" />}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col gap-6">
        <div className="border-b pb-4">
          <h2 className="text-lg font-medium">{currentSection.name}</h2>
          <p className="text-muted-foreground text-sm">
            {!isAdmin && currentTab.moderatorDescription ? currentTab.moderatorDescription : currentTab.description}
          </p>
        </div>

        {currentSection.tabs.length === 1 ? (
          renderTab(currentTab.key)
        ) : (
          <Tabs
            value={currentTab.key}
            onValueChange={(value) => setActiveTab(value as AdminTabKey)}
            activationMode="manual"
            className="gap-6"
          >
            <TabsList aria-label={`${currentSection.name} tabs`} className="h-auto w-full flex-wrap justify-start sm:w-fit">
              {currentSection.tabs.map((tab) => (
                <TabsTrigger key={tab.key} value={tab.key} className="h-8 flex-none px-3">
                  {tab.name}
                </TabsTrigger>
              ))}
            </TabsList>
            <TabsContent key={currentTab.key} value={currentTab.key} className="flex flex-col gap-6">
              {renderTab(currentTab.key)}
            </TabsContent>
          </Tabs>
        )}
      </section>
    </main>
  );
}
