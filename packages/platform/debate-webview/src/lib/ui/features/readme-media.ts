/**
 * @fileoverview The root `README.md`'s banner, badges and product
 * screenshots, as data the features page renders.
 *
 * The README is the repo's front page and this panel is the app's, so they
 * show the same imagery: the banner, every badge row in the README's order,
 * and one screenshot per workspace (LEARN, CARDS, FIAT, REASON). The
 * README stays the source — edit it first, then mirror the change here;
 * `test/lib/ui/readme-media.test.ts` fails when the two drift apart.
 *
 * @module features/readme-media
 */

import {
  STATUS_BADGE_ALT,
  STATUS_BADGE_SRC_DARK,
  STATUS_BADGE_SRC_LIGHT,
  STATUS_PAGE_URL,
} from "./status-badge";

/** One badge from the README's centered badge block. */
export interface ReadmeBadge {
  /** Badge image URL, exactly as the README has it. */
  src: string;
  /** Alt text for the badge image. */
  alt: string;
  /** Where the badge links; absent for the README's unlinked tech badges. */
  href?: string;
  /** Pixel height the README pins the badge to, when it pins one. */
  height?: number;
  /**
   * Dark-theme image for a `<picture>` / `prefers-color-scheme: dark`
   * source (UptimeRobot status badge). Absent for ordinary single-src badges.
   */
  darkSrc?: string;
}

/** One workspace screenshot and the heading it sits above in the README. */
export interface ReadmeShowcase {
  /** The workspace's acronym, as the README's heading names it. */
  name: string;
  /** Emoji the README's heading leads with. */
  emoji: string;
  /** What the acronym stands for. */
  expansion: string;
  /** Screenshot URL on imgur. */
  image: string;
  /** App route the workspace lives on. */
  href: string;
}

/** The README's full-width banner. */
export const README_BANNER = "https://i.imgur.com/js2vx7c.png";

/**
 * Practice & Coaching homepage tab / welcome-email promo for video Alternatives:
 * Aff win chance for the speech as given versus AI rebuttal redos.
 */
export const OUTCOMES_PROMO_IMAGE = "https://i.imgur.com/mT2umOx.jpeg";

/** Accessible label for {@link OUTCOMES_PROMO_IMAGE}. */
export const OUTCOMES_PROMO_ALT =
  "Alternatives tab: Aff win chance for the speech as given versus three rebuttal redos";

/** Caption under the Practice & Coaching outcomes promo image (also used in the welcome email). */
export const OUTCOMES_PROMO_CAPTION =
  "Alternative video outcomes and rebuttal redos — see how different responses swing the ballot.";

/** Absolute destination for the Practice & Coaching tab's outcomes / rebuttal-redos promo. */
export const PRACTICE_OUTCOMES_HREF = "https://debate-ai.com/videos";

/**
 * The project's YouTube video, embedded on the features page.
 *
 * The same video the README's YouTube badge links to, promoted to an embed so a
 * reader gets the tour without leaving the page. Its poster frame is the
 * README's banner (`README_BANNER`), which is the button that starts it.
 *
 * `youtube-nocookie.com` rather than `youtube.com/embed`: the embeddable host
 * does not drop tracking cookies until the reader actually presses play, which
 * is what makes the click-to-load poster in `FeaturesPanel` worth having.
 */
export const README_VIDEO = {
  /** YouTube video id — the one the README's YouTube badge points at. */
  id: "XB0tzpBUEKQ",
  title: "Debate AI video intro",
  /** Canonical watch page, for readers who would rather watch it there. */
  watchUrl: "https://www.youtube.com/watch?v=XB0tzpBUEKQ",
} as const;

/** The README's badges, one array per `<br />`-separated row. */
export const README_BADGE_ROWS: ReadmeBadge[][] = [
  [
    {
      href: "https://d.ebate.app/journal",
      src: "https://i.imgur.com/XlRIZzi.png",
      alt: "DOI",
    },
    {
      href: "https://www.reddit.com/r/Debate+PublicForumDebate+lincolndouglas+policydebate/",
      src: "https://img.shields.io/badge/_Reddit-FF4500?style=for-the-badge&logo=reddit&logoColor=white",
      alt: "Reddit Forum",
      height: 20,
    },
    {
      href: "https://debate-ai.com/docs",
      src: "https://img.shields.io/badge/Docs-blue?logo=ReadTheDocs&logoColor=white",
      alt: "Documentation",
    },
    {
      href: "https://debate-ai.com/docs/dev",
      src: "https://img.shields.io/badge/Dev-1F2937?logo=ReadTheDocs&logoColor=red",
      alt: "Developer docs",
    },
    {
      href: "https://debate-ai.com/api",
      src: "https://img.shields.io/badge/API-blue?logo=fastapi&logoColor=white",
      alt: "API",
    },
    {
      href: "https://youtu.be/XB0tzpBUEKQ",
      src: "https://img.shields.io/badge/YouTube-red?style=for-the-badge&logo=youtube&logoColor=white",
      alt: "YouTube",
      height: 20,
    },
    {
      href: "https://deepwiki.com/debate/debate-ai.com",
      src: "https://img.shields.io/badge/DeepWiki-000?logo=github",
      alt: "Ask DeepWiki",
    },
    {
      href: "https://drive.google.com/file/d/1lC_PNxwbdy95zzlyHqfaGFo8G9Vu35xN/view?usp=sharing",
      src: "https://img.shields.io/badge/%F0%9F%96%BC%EF%B8%8F_Pitch-DB2777?style=for-the-badge",
      alt: "Pitch",
      height: 20,
    },
  ],
  [
    {
      href: "https://debate-ai.com",
      src: "https://img.shields.io/badge/App-blueviolet?style=for-the-badge&logo=googlechrome&logoColor=white",
      alt: "Website",
      height: 20,
    },
    {
      href: "https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request",
      src: "https://img.shields.io/badge/PRs-welcome-brightgreen.svg",
      alt: "PRs Welcome",
    },
    {
      href: "https://deploy.workers.cloudflare.com/?url=https://github.com/debate/debate-ai.com",
      src: "https://deploy.workers.cloudflare.com/button",
      alt: "Deploy to Cloudflare Workers",
      height: 24,
    },
    {
      src: "https://img.shields.io/badge/Claude-D97757?logo=claude&logoColor=white",
      alt: "Claude",
    },
    {
      src: "https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white",
      alt: "Next.js",
    },
    {
      src: "https://img.shields.io/badge/Cloudflare-F38020?logo=cloudflareworkers&logoColor=white",
      alt: "Cloudflare Workers",
    },
    {
      src: "https://img.shields.io/badge/shadcn%2Fui-000000?logo=shadcnui&logoColor=white",
      alt: "shadcn/ui",
    },
    {
      href: "https://grab.js.org",
      src: "https://img.shields.io/badge/%F0%9F%91%8F%20grab--url-beige",
      alt: "grab.js.org",
    },
  ],
  [
    {
      href: "https://github.com/debate/debate-ai.com/actions/workflows/cloudflare-workers-deploy.yml",
      src: "https://github.com/debate/debate-ai.com/actions/workflows/cloudflare-workers-deploy.yml/badge.svg?branch=master",
      alt: "CI status",
    },
    {
      href: "https://github.com/debate/debate-ai.com/actions/workflows/test-packages.yml",
      src: "https://github.com/debate/debate-ai.com/actions/workflows/test-packages.yml/badge.svg?branch=master",
      alt: "CI status",
    },
    {
      href: STATUS_PAGE_URL,
      src: STATUS_BADGE_SRC_LIGHT,
      darkSrc: STATUS_BADGE_SRC_DARK,
      alt: STATUS_BADGE_ALT,
    },
    {
      href: "https://github.com/debate/debate-ai.com/graphs/contributors",
      src: "https://img.shields.io/github/contributors/debate/debate-ai.com",
      alt: "Contributors",
    },
    {
      href: "https://github.com/debate/debate-ai.com/pulls",
      src: "https://img.shields.io/github/issues-pr/debate/debate-ai.com?logo=github&label=PRs",
      alt: "Open Pull Requests",
    },
    {
      href: "https://discord.gg/FmeEKc7uNP",
      src: "https://img.shields.io/discord/1110227955554209923.svg?label=Chat&logo=Discord&colorB=7289da&style=flat",
      alt: "Join Discord",
    },
  ],
  [
    {
      href: "https://codecov.io/gh/debate/debate-ai.com",
      src: "https://img.shields.io/badge/%EB%AA%A8%20lines-200k-yellow",
      alt: "Lines of code",
    },
    {
      href: "https://codecov.io/gh/debate/debate-ai.com",
      src: "https://codecov.io/gh/debate/debate-ai.com/graph/badge.svg",
      alt: "Coverage",
    },
    {
      href: "https://github.com/debate/debate-ai.com/commits/master/",
      src: "https://img.shields.io/github/last-commit/debate/debate-ai.com.svg",
      alt: "GitHub last commit",
    },
    {
      href: "https://github.com/debate/debate-ai.com/graphs/contributors",
      src: "https://img.shields.io/github/commit-activity/m/debate/debate-ai.com",
      alt: "Commit activity",
    },
    {
      href: "https://github.com/debate/debate-ai.com/commits/master/",
      src: "https://img.shields.io/github/commit-activity/t/debate/debate-ai.com/master?label=commits",
      alt: "GitHub commits",
    },
  ],
];

/** The README's workspace sections that carry a screenshot, in README order. */
export const README_SHOWCASE: ReadmeShowcase[] = [
  {
    name: "LEARN",
    emoji: "🎥",
    expansion: "Lectures from Educators, Archive of Rounds & Notes",
    image: "https://i.imgur.com/eIQB4Sp.png",
    href: "/videos",
  },
  {
    name: "CARDS",
    emoji: "📚",
    expansion: "Crowdsourced Annotated Research for Debating Solutions",
    image: "https://i.imgur.com/VbJF0Bx.png",
    href: "/research/cards",
  },
  {
    name: "FIAT",
    emoji: "⚖️",
    expansion: "Forum for Issue Analysis on Topic",
    image: "https://i.imgur.com/6GGd87d.png",
    href: "/debate",
  },
  {
    name: "REASON",
    emoji: "📝",
    expansion: "Research Editor for Annotated Summaries in Outline Notation",
    image: "https://i.imgur.com/aTwWxWz.png",
    href: "/reason-editor",
  },
];
