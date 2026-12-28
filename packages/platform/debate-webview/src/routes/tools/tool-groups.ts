import {
  Trophy, Inbox, Award, Library, History,
  GraduationCap, FileText, Flower2, Type,
  ListTree, Bot, BarChart3, Users2, School,
  Medal, Target, BookOpen,
  ListChecks, Flame, CheckSquare, Landmark, MapPin, Sparkles, Bell, Contact,
  Rss, Gauge, Crown, Send, Smartphone, Star, Coins, CalendarDays, ShoppingBag,
  type LucideIcon,
} from "lucide-react"

/**
 * @fileoverview The `/tools` catalog — every workspace, research, and
 * practice tool in the app, grouped under a heading. Pulled out of
 * `app/tools/page.tsx` (which still owns the grid layout) so this data can
 * also drive the favorite-tools UI: `lib/hooks/useFavoriteTools.ts`'s
 * favorites strip on `/tools` and the "Favorite tools" section on
 * `/settings` (which carried a favourites list of its own) both needed
 * to resolve a starred `href` back to its label/icon/description, which
 * only this module — not the account-linked `favoriteTools` list itself —
 * knows how to do. `debate-round`'s `state/favoriteTools.ts` (the shared
 * package used by both the `/tools` UI and the `/api/settings` route)
 * deliberately stays unaware of this catalog: it validates a favorite's
 * shape (an in-app path), not its membership in this specific list, so
 * this file can be edited freely without touching the shared package.
 *
 * @module app/tools/tool-groups
 */

export type Tool = {
  href: string
  label: string
  description: string
  icon: LucideIcon
  /** A few concrete things this tool does, shown under its description.
   *  Optional — most tools stay adequately described by `description`
   *  alone; add highlights where a one-liner undersells what's there. */
  highlights?: string[]
}

export const TOOL_GROUPS: { heading: string; tools: Tool[] }[] = [
  {
    heading: "Workspaces",
    tools: [
      {
        href: "/flow2", label: "Flow2", icon: Flower2,
        description: "A friendly, step-by-step Public Forum flow sheet for judges and debaters — with speech guide, timers, extended-argument connectors, drop detection, print ballot, and optional OpenRouter AI round summary.",
        highlights: [
          "Guided 11-step speech order for both Pro-first and Con-first rounds, with built-in speech and prep timers",
          "Pro, Con, and Both sheets views with Focus mode, reply links, Unanswered? reminders, and automatic dropped-argument detection",
          "Two-page landscape print layout, ballot summary copy, rounds you can save to your account, and optional OpenRouter AI feedback",
        ],
      },
      {
        href: "/reason-editor", label: "Reason Editor", icon: FileText,
        description: "Draft and organize debate cards and outlines in the native REASON document editor, saved to your own account.",
        highlights: [
          "Google-Docs-style menu bar (File/Edit/Card/Format/Insert/AI/View/Tools/Workspace) above the ribbon",
          "Ctrl/Cmd-P opens Search Everything — cards, commands, settings, files, and now other tools, all from one bar",
          "Verbatim/Debate Editor-compatible shortcuts: short cites, condense, emphasis, move-heading, send-to-speech-doc",
        ],
      },
      {
        href: "/research/docs", label: "Debate Docs", icon: BookOpen,
        description: "Write annotated summaries and case outlines in the REASON Docs research editor.",
        highlights: ["Nested document tree", "Outline Notation for case structure"],
      },
      {
        href: "/research/market", label: "File Market", icon: ShoppingBag,
        description: "Sell your research files or buy other debaters'. Every file's table of contents is free to read; buying unlocks the cards.",
        highlights: ["\"Sell…\" on any file in the Files sidebar sets a price", "Fund your wallet with $10 or $20 through Stripe", "Purchases save the full file to your own files"],
      },
      {
        href: "/research/agents", label: "Research Agents", icon: Bot,
        description: "Open the quick-search research agents — research chat plus the document editor — beside the main sidebar instead of taking over the screen.",
        highlights: ["Research chat tabs next to your documents", "The main sidebar stays on screen", "The full-screen version is still Debate Docs"],
      },
      {
        href: "/research", label: "Teamwork", icon: Library,
        description: "Work a topic with your squad end to end, get ready for a round, and coach — on one page of labelled sidebar groups: Team & Research, Round Prep, Coaching, and Progress & Rewards.",
        highlights: [
          "Topic coverage dashboard and peer review",
          "Round Prep tabs: Pre-Round Briefings, Scout-to-Strategy, Opponent Team Profiles and Judge Profiles",
          "Coaching tabs: AI Coach Mode, Coaching Programs, Team Calendar, Coach Materials, Prediction Markets, Laptop-less Debating, Debate Institute",
          "Briefings and the case-choice ranking read straight from the saved opponent and judge profiles",
          "Prep room, task routing, quests, and Debater Level (XP for cutting cards and practice rounds)",
        ],
      },
    ],
  },
  {
    heading: "Community & Progress",
    tools: [
      {
        href: "/coaching/leaderboard", label: "Leaderboard", icon: Trophy,
        description: "Rank contributors by helpfulness score, tier, badges, and quest streak.",
        highlights: ["Ranked by total helpfulness score across every contribution kind", "Tier, streak, and merged tier/streak-milestone badges per row", "Your own row highlighted with a \"You\" badge when signed in"],
      },
      {
        href: "/news", label: "Forums", icon: Rss,
        description: "A single feed for product updates and community announcements — new features, Daily Best Card winners, and Contributor Award standings.",
        highlights: ["Hand-picked product-update posts", "Auto-posts Daily Best Card and Contributor Award announcements", "Filter by category, like, and mark read"],
      },
      {
        href: "/research/cards/awards", label: "Contributor Awards", icon: Medal,
        description: "See category winners for best evidence finder, best explainer, and more, ranked by helpfulness score.",
        highlights: ["One card per contribution kind — evidence, summaries, highlights, annotations, arguments, refutations", "Freeze a day's standings as an official announced result"],
      },
      {
        href: "/research/cards/best-card", label: "Daily Best Card", icon: Sparkles,
        description: "Check today's highest-helpfulness card along with every past day's winner.",
        highlights: ["Live leader computed from the Contributions Feed", "Announce a day's winner to freeze it against later submissions"],
      },
      {
        href: "/research/cards/progress", label: "Progress", icon: Award,
        description: "Track every contributor's unlock tier, badges, and daily-quest streak.",
        highlights: ["Tier, unlocked task skill level, streak, and badges per row", "Shows exactly how far each contributor is from the next tier"],
      },
      {
        href: "/research/cards/scoring", label: "LLM Card Scoring", icon: Gauge,
        description: "Score cards for relevance, clarity, uniqueness, evidence quality, and usability.",
        highlights: ["Deterministic five-dimension heuristic score, ranked across every submitted card", "Likely-duplicate flag checked against the real Shared Evidence Library corpus", "Optional real Anthropic-backed qualitative verdict per card"],
      },
      {
        href: "/research/cards/revisions", label: "Revision Incentives", icon: History,
        description: "See contributors ranked by reward points earned improving weak cards, strengthening citations, and refreshing stale evidence.",
        highlights: ["Points for quality gains, citation completeness, and fresher evidence", "Weak-card improvements score double"],
      },
      {
        href: "/research/cards/group-challenges", label: "Group Challenges", icon: Target,
        description: "Create squad-scoped friendly challenges, like completing a set of blocks or winning a rebuttal exercise.",
        highlights: ["Contribution-count or recorded-win challenge goals", "Live per-member standings with an MVP badge for the leader"],
      },
      {
        href: "/coaching/progress", label: "Research Progress", icon: ListChecks,
        description: "Review each contributor's contribution history and per-topic task completion.",
        highlights: ["Contributions, task completion rate, and per-topic breakdown per row"],
      },
      {
        href: "/research?section=level", label: "Debater Level", icon: Star,
        description: "Level up like a video game: earn XP for cutting cards, redoing rebuttals, and practice rounds.",
        highlights: ["Daily challenges like \"Cut 5 cards\" and \"Redo a rebuttal\"", "Level, rank title, XP bar, and lifetime milestones"],
      },
      {
        href: "/research/cards/streaks", label: "Quest Streaks", icon: Flame,
        description: "See every contributor's daily-quest streak and the milestone badges it has earned.",
        highlights: ["Current and longest streak, plus 3/7/14/30-day milestone badges", "Run today's mission check on demand"],
      },
      {
        href: "/research/cards/quests", label: "Daily Quests", icon: CheckSquare,
        description: "Track team goals like \"find 5 solvency cards\" against today's live progress from real contributions.",
        highlights: ["Progress tracked live against same-day contribution submissions", "Bulk-seed quests from a topic's under-covered arguments"],
      },
      {
        href: "/research/cards/collaboration", label: "Team Collaboration Mode", icon: Users2,
        description: "Leave live prep notes on a shared topic sprint, grouped by topic.",
        highlights: ["Open / covered / needs-follow-up cycle per note", "Assign a note to a teammate directly from the board"],
      },
    ],
  },
  {
    heading: "Prep & Practice",
    tools: [
      {
        href: "/contacts", label: "Contacts", icon: Contact,
        description: "Your contacts list — requests, blocking, who's online, and the live cards contacts shared with you.",
        highlights: ["Share the open Reason Editor document as a live co-editing card with a contact", "Shared cards show as available on every device you sign in on"],
      },
      {
        href: "/notifications", label: "Notifications", icon: Bell,
        description: "See assignee notifications for prep notes handed off to you as a task.",
        highlights: ["Fires automatically the moment a Prep Note is assigned to you", "Mark individual notifications read, newest first"],
      },
      {
        href: "/research?section=ai-coach", label: "AI Coach Mode", icon: GraduationCap,
        description: "Get extension, refutation, collapse, and weighing prompts generated from each round's flow.",
        highlights: ["Template prompts per round + side, generated from the flow", "\"Get AI feedback\" expands any prompt into open-ended coaching"],
      },
      {
        href: "/practice/judge-decision", label: "AI Judge Decision", icon: Landmark,
        description: "Generate an AI round decision under a round's saved judge paradigm and flow summary.",
        highlights: ["Decision reasoning grounded in the round's saved paradigm", "Reads the same flow summary the Argument Tree Outline shows"],
      },
      {
        href: "/summaries", label: "Speech Transcript Summaries", icon: FileText,
        description: "Get per-argument summaries derived from each round's flow, with cross-exam questions and extension ideas.",
        highlights: ["One summary per argument, straight from the flowed grid", "Cross-exam question and extension-idea suggestions included"],
      },
      {
        href: "/coaching/standings", label: "Tournament Results", icon: Medal,
        description: "Log or import your teams' tournament results, saved to your account, and rank teams, schools and tournaments by tournament points.",
        highlights: ["Finish, bid level and prelim record per tournament, logged by hand or pasted as CSV", "Standings ranked from every logged result", "Saved to your account when signed in, so the log follows you to every device"],
      },
      {
        href: "/word-count", label: "Word-Count Speeches", icon: Type,
        description: "Practice speeches bounded by a maximum word count instead of a time limit.",
        highlights: ["Live word-count badge recomputed on every keystroke", "One text area per speech in the chosen word-count format"],
      },
      {
        href: "/outline", label: "Argument Tree Outline", icon: ListTree,
        description: "Browse a filterable outline of each round's flow, grouped by heading.",
        highlights: ["Filter by kind, side, speech, argument type, contributor, and evidence status", "\"Unanswered only\" toggle to spot open arguments fast"],
      },
      {
        href: "/practice/debates", label: "Practice Debates", icon: Trophy,
        description: "Practice against other people and the AI from one sidebar: Practice (Group Lessons, Practice Partners, Practice Round Simulator, Practice vs AI, Word-Count Speeches, AI Judge Decision, Forums) plus Online Challenges, Practice Drills, Practice Partners, Topic Sign-ups, Judge Sign-ups and Topics.",
        highlights: [
          "Practice: Group Lessons, Practice Partners (challenges, partner matching, online coaching), Practice Round Simulator, Practice vs AI, Word-Count Speeches, AI Judge Decision and Forums",
          "Online Challenges: written debates against players or the AI on any resolution, for XP, win-streak boosts and trophies",
          "Practice Drills: overview, frontline, cross-ex and collapse prompts generated from a round's flow",
          "Practice Partners: challenge debaters to a virtual round, or volunteer to debate, judge or coach",
          "Judge Sign-ups: sign up to judge tournament weekends, and hire judges from the Judge Pool",
          "Topics: every season's resolutions and research areas, also at /topics",
        ],
      },
      {
        href: "/practice/predictions", label: "Prediction Markets", icon: Coins,
        description: "Bet play-money points on who wins a debate, who wins a tournament, and whose team rating goes up.",
        highlights: ["Everyone starts with 1,000 points — play money, no cash value", "Prices come from an automated market maker and move with every bet", "Markets tied to hosted rounds, events or the rankings settle themselves"],
      },
      {
        href: "/practice/versus-ai", label: "Practice vs AI", icon: Bot,
        description: "Choose a difficulty, a topic and an opponent; the AI finds cards and cases, summarizes both sides, then debates you in a timed round.",
        highlights: [
          "Three-step setup: difficulty, topic and side, then one of thirteen opponent personas",
          "The opponent preps first: evidence cards, caselist outlines and a summary of each side's arguments",
          "Timed opening, cross-examination and closing phases with an AI verdict",
          "The round simulator (judge paradigms, saved rounds, replays, team matchups) on the same page",
        ],
      },
      {
        href: "/annotations", label: "Flow Annotations", icon: MapPin,
        description: "Drop timestamped flow annotations while watching a streamed or recorded round, and jump back to them.",
        highlights: ["Tied to a specific flowed argument, not just a raw timestamp", "Jump straight back to the moment from the annotation later"],
      },
      {
        href: "/speech-documents", label: "Speech Documents", icon: Send,
        description: "A history of evidence sent into your designated speech document from the Reason Editor.",
        highlights: ["Sent via Reason Editor's backtick (`) / Alt-backtick keys, after marking a pane as the speech doc from the File menu's Speech section", "Newest-first list with a per-entry Remove and a Clear history action"],
      },
    ],
  },
  {
    heading: "Community",
    tools: [
      {
        href: "/research?section=laptopless", label: "Laptop-less Debating", icon: Smartphone,
        description: "Gear picks and a step-by-step guide to prepping, flowing, and speaking off just a mobile phone — no laptop.",
        highlights: [
          "Recommended phone mount and keyboard gear, with Amazon links",
          "How to prep speeches, flow, and time rounds from a phone browser",
          "Speaking-off-your-phone checklist for round day",
        ],
      },
      {
        href: "/rank", label: "Team & School Debate Rankings", icon: Crown,
        description: "Debate team rankings, leaderboard, and Elo ratings.",
      },
      {
        href: "/research?section=programs", label: "Coaching Programs", icon: School,
        description: "Run group coaching spaces scoped to a squad roster.",
        highlights: ["A shared topic sprint, group-challenge standings, and drills in one board", "Scoped to a named squad roster you control"],
      },
      {
        href: "/research?section=calendar", label: "Team Calendar", icon: CalendarDays,
        description: "Schedule tasks, assignments and group-only virtual tournaments for each group you coach.",
        highlights: ["Deadlines with assignees and per-researcher completion", "Round-robin tournaments open only to that group's roster"],
      },
      {
        href: "/research?section=materials", label: "Coach Materials", icon: BookOpen,
        description: "Upload grounding materials for the team coach AI and preview which ones answer a question.",
        highlights: ["Upload a .docx/.txt/.md file or dictate by voice instead of pasting text", "Preview which materials a question would draw on before asking"],
      },
    ],
  },
]

/** Every tool across every group, flattened — the lookup `useFavoriteTools`-consuming UI (the favorites strip on `/tools`) uses to resolve a starred `href` back to its label/icon/description. */
export const ALL_TOOLS: Tool[] = TOOL_GROUPS.flatMap((group) => group.tools)
