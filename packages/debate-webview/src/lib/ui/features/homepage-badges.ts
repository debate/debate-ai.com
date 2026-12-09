/**
 * @fileoverview The badge strip the homepage shows under its hero.
 *
 * Curated for the site from the README-style centered badge block (hero image
 * plus four `<br />`-separated rows). Kept separate from `readme-media.ts` so
 * a README edit does not change the homepage unless these rows are updated
 * too. Rows wrap naturally on narrow screens.
 *
 * @module features/homepage-badges
 */

import type { ReadmeBadge } from "./readme-media";

/**
 * Homepage badges as four rows matching the README-style block:
 * App/DOI/community links, uptime/CI/community, LOC/coverage/commits,
 * then PRs welcome / Deploy / stack badges.
 */
export const HOMEPAGE_BADGE_ROWS: ReadmeBadge[][] = [
  [
    {
      href: "https://debate-ai.com",
      src: "https://img.shields.io/badge/App-blueviolet?style=for-the-badge&logo=googlechrome&logoColor=white",
      alt: "Website",
      height: 20,
    },
    {
      href: "https://d.ebate.app/journal",
      src: "https://zenodo.org/badge/DOI/10.5281/zenodo.20320093.svg",
      alt: "DOI",
    },
    {
      href: "https://www.reddit.com/r/Debate+PublicForumDebate+lincolndouglas+policydebate/",
      src: "https://img.shields.io/badge/_Reddit-FF4500?style=for-the-badge&logo=reddit&logoColor=white",
      alt: "Reddit Forum",
      height: 20,
    },
    {
      href: "https://www.tabroom.com/",
      src: "https://img.shields.io/badge/🏆_Tournaments-informational?style=for-the-badge",
      alt: "Tournaments",
      height: 20,
    },
    {
      href: "https://debate-ai.com/docs",
      src: "https://img.shields.io/badge/Docs-blue?logo=ReadTheDocs&logoColor=white",
      alt: "Documentation",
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
  ],
  [
    {
      href: "https://status.debate-ai.com",
      src: "https://uptime.betterstack.com/status-badges/v1/monitor/2yp1i.svg",
      alt: "Production uptime",
    },
    {
      href: "https://deepwiki.com/debate/debate-ai.com",
      src: "https://img.shields.io/badge/Ask_DeepWiki-000?logo=github",
      alt: "Ask DeepWiki",
    },
    {
      href: "https://github.com/debate/debate-ai.com/actions/workflows/cloudflare-workers-deploy.yml",
      src: "https://github.com/debate/debate-ai.com/actions/workflows/cloudflare-workers-deploy.yml/badge.svg?branch=master",
      alt: "CI status",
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
      alt: "200k lines",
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
  [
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
];
