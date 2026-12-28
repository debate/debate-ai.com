/**
 * @fileoverview Every page of the app, for hosts that route without Next.
 *
 * Under Next the `app/` directory is the route table and each `page.tsx`
 * there re-exports its page from this folder. A host without Next (the
 * browser extension) routes through this list instead — same patterns, same
 * page modules, each loaded only when it is first visited.
 *
 * `CLIENT_ROUTES` covers the pages the web app renders on the server because
 * they read the session or D1 directly; here each has a client version that
 * asks the API for the same thing (see `./_client`).
 *
 * Team profiles are listed twice: the web app serves them at `@<team>`
 * handles (`/@harker-lin-lee`) via a rewrite of `app/teams/[team]`, and a
 * segment like `@[team]` matches here directly (see `host/match`).
 * The plain `/teams/[team]` pattern stays for links written before
 * the move. School profiles share the `@` handles (`/@michigan`): the
 * same page renders the school when the handle names one, and
 * `/schools/[school]` stays for older links.
 *
 * `test/routes/route-table.test.ts` fails when a page is added to `app/`
 * and not here.
 */

import type { ComponentType, ReactNode } from "react"

type PageModule = { default: ComponentType<any> }
type LayoutModule = { default: ComponentType<{ children: ReactNode }> }

export interface AppRoute {
  /** Next-style pattern: `/videos/[category]`, `/tournament/[[...slug]]`. */
  pattern: string
  load: () => Promise<PageModule>
  /** The nearest `layout.tsx` wrapping this page, if any below the root. */
  layout?: () => Promise<LayoutModule>
}

export const PAGE_ROUTES: AppRoute[] = [
  { pattern: "/about", load: () => import("./about/page") },
  { pattern: "/annotations", load: () => import("./annotations/page") },
  { pattern: "/auth/extension-complete", load: () => import("./auth/extension-complete/page") },
  { pattern: "/auth/native-callback", load: () => import("./auth/native-callback/page") },
  { pattern: "/auth/native-complete", load: () => import("./auth/native-complete/page") },
  { pattern: "/auth/qwksearch-extension-complete", load: () => import("./auth/qwksearch-extension-complete/page") },
  { pattern: "/practice/briefings", load: () => import("./briefings/page") },
  { pattern: "/research/cards", load: () => import("./cards/page"), layout: () => import("./cards/layout") },
  // Cite permalinks (`/cite/Brooks23nytimes`) open the same CARDS workspace with that card selected.
  { pattern: "/cite/[slug]", load: () => import("./cite/[slug]/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/argument-library", load: () => import("./cards/argument-library/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/awards", load: () => import("./cards/awards/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/best-card", load: () => import("./cards/best-card/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/brainstorm", load: () => import("./cards/brainstorm/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/collaboration", load: () => import("./cards/collaboration/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/contributions", load: () => import("./cards/contributions/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/coverage", load: () => import("./cards/coverage/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/group-challenges", load: () => import("./cards/group-challenges/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/inbox", load: () => import("./cards/inbox/page"), layout: () => import("./cards/layout") },
  { pattern: "/coaching/leaderboard", load: () => import("./cards/leaderboard/page") },
  { pattern: "/coaching/leaderboard/[contributorId]", load: () => import("./cards/leaderboard/[contributorId]/page") },
  { pattern: "/research/cards/library", load: () => import("./cards/library/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/prep-room", load: () => import("./cards/prep-room/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/progress", load: () => import("./cards/progress/page"), layout: () => import("./cards/layout") },
  { pattern: "/coaching/progress", load: () => import("./cards/progress-tracking/page") },
  { pattern: "/research/cards/quests", load: () => import("./cards/quests/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/reviews", load: () => import("./cards/reviews/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/revisions", load: () => import("./cards/revisions/page"), layout: () => import("./cards/layout") },
  { pattern: "/research/cards/scoring", load: () => import("./cards/scoring/page"), layout: () => import("./cards/layout") },
  { pattern: "/practice/level", load: () => import("./cards/level/page") },
  { pattern: "/research/cards/streaks", load: () => import("./cards/streaks/page"), layout: () => import("./cards/layout") },
  { pattern: "/coaching", load: () => import("./coach/page") },
  { pattern: "/coaching/materials", load: () => import("./coach-materials/page") },
  { pattern: "/coaching/ai-coach", load: () => import("./coaching/page") },
  { pattern: "/coaching/programs", load: () => import("./coaching-programs/page") },
  { pattern: "/coaching/calendar", load: () => import("./team-calendar/page") },
  // AI Response-Outcome Charts: out of every menu, but its synced reports open here.
  { pattern: "/coaching/outcomes", load: () => import("./outcomes/page") },
  // Tournament results for team standings; the account's saved-data API links each synced result here.
  { pattern: "/coaching/standings", load: () => import("./standings/page") },
  { pattern: "/contacts", load: () => import("./contacts/page") },
  { pattern: "/debate", load: () => import("./debate/page") },
  { pattern: "/debate/[tournament]/[teams]", load: () => import("./debate/[tournament]/[teams]/page") },
  { pattern: "/flow2", load: () => import("./flow2/page") },
  { pattern: "/research/agents", load: () => import("./research/agents/page") },
  { pattern: "/research/docs", load: () => import("./doc/page") },
  { pattern: "/research/docs/[slug]", load: () => import("./doc/[slug]/page") },
  { pattern: "/research/market", load: () => import("./market/page") },
  { pattern: "/research/market/[id]", load: () => import("./market/[id]/page") },
  { pattern: "/research/publishers/[slug]", load: () => import("./market/publishers/[slug]/page") },
  // Practice Debates; the three old routes (challenges, drills, partners) open its tabs.
  { pattern: "/practice/debates", load: () => import("./practice-debates/page") },
  { pattern: "/practice/challenges", load: () => import("./challenges/page") },
  { pattern: "/practice/drills", load: () => import("./drills/page") },
  { pattern: "/practice/features", load: () => import("./features/page") },
  { pattern: "/practice/forums", load: () => import("./forums/page") },
  { pattern: "/practice/forums/[threadId]", load: () => import("./forums/[threadId]/page") },
  { pattern: "/practice/watch/[sessionId]", load: () => import("./practice/watch/[sessionId]/page") },
  { pattern: "/practice/judge-decision", load: () => import("./judge-decision/page") },
  { pattern: "/practice/judges", load: () => import("./judges/page") },
  { pattern: "/lectures", load: () => import("./videos/page") },
  { pattern: "/lectures/[category]", load: () => import("./videos/[category]/page") },
  { pattern: "/legal/privacy", load: () => import("./legal/privacy/page") },
  { pattern: "/legal/terms", load: () => import("./legal/terms/page") },
  { pattern: "/login", load: () => import("./login/page") },
  { pattern: "/login/two-factor", load: () => import("./login/two-factor/page") },
  { pattern: "/news", load: () => import("./news/page") },
  { pattern: "/notifications", load: () => import("./notifications/page") },
  { pattern: "/practice/opponents", load: () => import("./opponents/page") },
  { pattern: "/outline", load: () => import("./outline/page") },
  { pattern: "/practice/partners", load: () => import("./practice-partners/page") },
  { pattern: "/practice/paradigm", load: () => import("./paradigm/page") },
  { pattern: "/practice/predictions", load: () => import("./predictions/page") },
  // The old Prep Workspace; it and the old prep routes above and below open the Research Workspace,
  // except `/practice/prep-notes`, which opens Coaching (its tab was removed).
  { pattern: "/practice/prep", load: () => import("./prep/page") },
  { pattern: "/practice/prep-notes", load: () => import("./prep-notes/page") },
  { pattern: "/practice/rankings", load: () => import("./videos/page") },
  { pattern: "/rank/[[...format]]", load: () => import("./rank/page") },
  // The browser extension's "Open in Debate AI editor" on a `.docx` link.
  { pattern: "/import/docx", load: () => import("./import/docx/page") },
  { pattern: "/reason-editor", load: () => import("./reason-editor/page") },
  { pattern: "/reason-editor/[slug]", load: () => import("./reason-editor/[slug]/page") },
  // A personal file's address: `/<username>/<folder path>/<doc slug>`
  // (e.g. `/alexgul/aff/k-aff-answers`). Served by the same editor page as
  // `/reason-editor`; every static pattern outranks it.
  { pattern: "/[username]/[...path]", load: () => import("./personal-docs/[username]/[...path]/page") },
  { pattern: "/research", load: () => import("./research/page") },
  { pattern: "/research/team", load: () => import("./research/team/page") },
  { pattern: "/schools/[school]", load: () => import("./schools/[school]/page") },
  { pattern: "/settings", load: () => import("./settings/page") },
  { pattern: "/settings/editor-panel", load: () => import("./settings/editor-panel/page") },
  { pattern: "/settings/preferences", load: () => import("./settings/preferences/page") },
  { pattern: "/settings/research", load: () => import("./settings/research/page") },
  { pattern: "/settings/research/[section]", load: () => import("./settings/research/[section]/page") },
  // Footer Unsubscribe link in every transactional email (`EmailLayout`).
  { pattern: "/unsubscribe", load: () => import("./unsubscribe/page") },
  { pattern: "/speech-documents", load: () => import("./speech-documents/page") },
  { pattern: "/topics", load: () => import("./videos/page") },
  { pattern: "/practice/strategy", load: () => import("./strategy/page") },
  { pattern: "/summaries", load: () => import("./summaries/page") },
  { pattern: "/practice/tabroom/[[...slug]]", load: () => import("./tabroom/[[...slug]]/page") },
  // Team and school profiles: `/@<handle>` in the web app (rewritten
  // from `app/teams/[team]`), plus the old `/teams/[team]` spelling.
  { pattern: "/@[team]", load: () => import("./teams/[team]/page") },
  { pattern: "/teams/[team]", load: () => import("./teams/[team]/page") },
  { pattern: "/coaching/laptopless", load: () => import("./coach-laptopless/page") },
  // Older Topics & Statistics addresses. Their research-area explorer is the
  // first section of `/topics`; hosts without the 308 still render that page.
  { pattern: "/practice/statistics", load: () => import("./videos/page") },
  { pattern: "/research/topics", load: () => import("./videos/page") },
  { pattern: "/flow2", load: () => import("./flow2/page") },
  { pattern: "/tournament/[[...slug]]", load: () => import("./tournament/[[...slug]]/page") },
  { pattern: "/videos", load: () => import("./videos/page") },
  { pattern: "/videos/[category]", load: () => import("./videos/[category]/page") },
  { pattern: "/word-count", load: () => import("./word-count/page") },
]

export const CLIENT_ROUTES: AppRoute[] = [
  { pattern: "/", load: () => import("./_client/HomeRoute") },
  { pattern: "/admin", load: () => import("./_client/AdminRoute") },
  { pattern: "/practice/versus-ai", load: () => import("./_client/VersusAiRoute") },
  // The Practice Round Simulator's old address: merged into Practice vs AI.
  { pattern: "/practice", load: () => import("./_client/VersusAiRoute") },
  { pattern: "/videos/watch/[slug]", load: () => import("./_client/VideoWatchRoute") },
  { pattern: "/videos/mini/[id]", load: () => import("./_client/VideoMiniRoute") },
  { pattern: "/videos/live/[id]", load: () => import("./_client/LiveRoundRoute") },
  { pattern: "/videos/playlists/[id]", load: () => import("./_client/SharedPlaylistRoute") },
  // Organization pages and posts (`/org/<slug>`, linked from News).
  { pattern: "/org/[slug]", load: () => import("./_client/OrgHomeRoute") },
  { pattern: "/org/[slug]/posts/[postSlug]", load: () => import("./_client/OrgPostRoute") },
  { pattern: "/org/[slug]/manage", load: () => import("./_client/OrgManageRoute") },
  // A round's short address is served by `/[username]/[...path]` below, which
  // hands it to the same watch page; this is the web app's own server route.
  { pattern: "/videos/code/[code]/[...segments]", load: () => import("./_client/VideoWatchRoute") },
  { pattern: "/videos/[category]/[event]/[matchup]", load: () => import("./_client/VideoWatchRoute") },
  { pattern: "/videos/[category]/[event]/[matchup]/[teams]", load: () => import("./_client/VideoWatchRoute") },
  { pattern: "/videos/[category]/[event]/[matchup]/[teams]/[variant]", load: () => import("./_client/VideoWatchRoute") },
  { pattern: "/videos/[category]/[event]/[matchup]/[teams]/[variant]/[...rest]", load: () => import("./_client/VideoWatchRoute") },
]

export const APP_ROUTES: AppRoute[] = [...PAGE_ROUTES, ...CLIENT_ROUTES]
