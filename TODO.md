
# Account data & tool integration (scheduled run, 2026-12-14 k, ask for a linked round first)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-round-practice-ai.mdx` (Paging Debate History): "A `?debate=` link still
pages through up to 10 older pages before the one-round lookup, rather than asking for the round first." Settings →
Saved data links every saved Practice vs AI round (`practice_vs_ai_debates`), so a link to a round past the newest 50
cost up to 10 page reads before it opened. No product call. (Tracker sync: this file was reset to the ideas list in
`e4337e5b`; the earlier run log is in its history. #2950 has merged; the only open PR, #2951, touches libSQL query
tests, none of these files. The new ideas below — fallacy detection, offline drafting — already ship in
`debate-speech-writer` / the service worker, so this run stays on the account-data idea.)

- [ ] **A Debate History link asks for its round by id before paging** (branch `claude/gifted-babbage-kbxo30`, PR #2952, started 2026-12-14)
      - Goal: `?debate=<id>` for a round not on the first page opens it with one `GET /api/vsbot/history?id=`
        request; paging through older rounds is only the fallback when that lookup fails.
      - Scope: `packages/debate-round-practice-ai` — `ui/DebateHistory.tsx` (lookup effect runs while `searching`,
        paging effect only after a failed lookup, a page that listed the round first keeps its copy, status line),
        `ui/history-link.ts` (doc comments).
      - Non-goals: server-side search; changing the page size, the 10-page fallback budget or the API.
      - [x] Acceptance: a link the first page lacks (older rounds remain) asks by id once and lists the round last,
            expanded, with no page reads; a later page that holds it moves it into place; a 404 says "isn't in your
            account" and reads no pages; a single page that lacks it says so with no lookup; "Looking for…" while
            the lookup runs; a thrown lookup falls back to the page search (budget, failed-page and manual-retry
            behaviour unchanged) and is never asked again.
      - [x] Tests: `test/debate-history.test.tsx` (deep-link block: 4 new — asks by id first, looking while it
            runs, a page's copy stays in place, no lookup on a single page; 5 updated to the fallback path).
      - [x] Docs: `features/rounds.mdx` (Reach every round you've saved); dev-docs
            `packages/debate-round-practice-ai.mdx` (Paging Debate History deep-link bullets; Known gap replaced by
            "a fetched round is listed out of date order until its page loads").
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass; `bun run coverage`: 32186 passed, 0 failed (2483 files passed,
            4 skipped). No lint script.
      - [ ] PR review (PR #2952).
      - Follow-up (docs, small): `dev-docs/database/app-schema.md` still says every Online debates row "links to the
        challenges board, not to the one challenge"; `onlineDebateHref` has linked the one challenge since
        `?challenge=` shipped. Not fixed here to keep this PR to one tool.

# Ideas for New Contributors


###  **Real-time Debate Rooms with WebSockets**

- **Description**: Implement live debate rooms where multiple users can join and debate in real-time with typing indicators, presence, and instant message delivery
- **Tech Stack**: WebSockets (Socket.io or native WS), Redis for pub/sub, React/Vue frontend
- **Difficulty**: Medium-High
- **Good First Issue**: Start with basic room creation/joining, then add real-time messaging

### **AI-Powered Argument Analysis & Feedback**

- **Description**: Build a feature that analyzes debate arguments for logical fallacies, evidence quality, and rhetorical strength, providing constructive feedback
- **use the llm in debate-speech-writer**
- **Difficulty**: High
- **Good First Issue**: Implement fallacy detection for common fallacies (ad hominem, straw man, false dichotomy)

- Service workers, IndexedDB for offline drafting, push notifications for debate updates
- Speech-to-text for arguments, text-to-speech for reading opponent arguments, voice activity detection





<p align="center">
    <img src="https://i.imgur.com/js2vx7c.png" width="800px" />    <br />   
    <a href="https://debate-ai.com"><img height="20px" src="https://img.shields.io/badge/App-blueviolet?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website" /></a>
      <a href="https://d.ebate.app/journal"><img src="https://i.imgur.com/XlRIZzi.png" alt="DOI" /></a>
     <a href="https://www.reddit.com/r/Debate+PublicForumDebate+lincolndouglas+policydebate/"><img  height="20px" src="https://img.shields.io/badge/_Reddit-FF4500?style=for-the-badge&logo=reddit&logoColor=white" alt="Reddit Forum"></a>
    <a href="https://www.tabroom.com/"><img height="20px" src="https://img.shields.io/badge/🏆_Tournaments-informational?style=for-the-badge" alt="Tournaments"></a>
    <a href="https://debate-ai.com/docs"><img src="https://img.shields.io/badge/Docs-blue?logo=ReadTheDocs&logoColor=white" alt="Documentation" /></a>
    <a href="https://debate-ai.com/api"><img src="https://img.shields.io/badge/API-blue?logo=fastapi&logoColor=white" alt="API" /></a>
    <a href="https://youtu.be/XB0tzpBUEKQ"><img height="20px" src="https://img.shields.io/badge/YouTube-red?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube" /></a>
    <br />
     <a href="https://status.debate-ai.com"><img
    src="https://uptime.betterstack.com/status-badges/v1/monitor/2yp1i.svg"
    alt="Production uptime"
  ></a>
        <a href="https://deepwiki.com/debate/debate-ai.com"><img src="https://img.shields.io/badge/Ask_DeepWiki-000?logo=github" alt="Ask DeepWiki" /></a>
    <a href="https://github.com/debate/debate-ai.com/actions/workflows/cloudflare-workers-deploy.yml"><img src="https://github.com/debate/debate-ai.com/actions/workflows/cloudflare-workers-deploy.yml/badge.svg?branch=master" alt="CI status" /></a>
    <a href="https://github.com/debate/debate-ai.com/graphs/contributors"><img src="https://img.shields.io/github/contributors/debate/debate-ai.com" alt="Contributors" /></a>
    <a href="https://github.com/debate/debate-ai.com/pulls"><img src="https://img.shields.io/github/issues-pr/debate/debate-ai.com?logo=github&label=PRs" alt="Open Pull Requests" /></a>   <a href="https://discord.gg/FmeEKc7uNP"><img src="https://img.shields.io/discord/1110227955554209923.svg?label=Chat&logo=Discord&colorB=7289da&style=flat" alt="Join Discord" /></a>       
    <br />
      <a href="https://codecov.io/gh/debate/debate-ai.com">    <img src="https://img.shields.io/badge/%EB%AA%A8%20lines-100k-yellow" /></a>
      <a href="https://codecov.io/gh/debate/debate-ai.com"><img src="https://codecov.io/gh/debate/debate-ai.com/graph/badge.svg" alt="Coverage" /></a>
    <a href="https://github.com/debate/debate-ai.com/commits/master/"><img src="https://img.shields.io/github/last-commit/debate/debate-ai.com.svg" alt="GitHub last commit" /></a>
    <a href="https://github.com/debate/debate-ai.com/graphs/contributors"><img src="https://img.shields.io/github/commit-activity/m/debate/debate-ai.com" alt="Commit activity" /></a>
    <a href="https://github.com/debate/debate-ai.com/commits/master/"><img src="https://img.shields.io/github/commit-activity/t/debate/debate-ai.com/master?label=commits" alt="GitHub commits" /></a>
    <br />
    <a href="https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" /></a>
       <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/debate/debate-ai.com"><img height="24px" src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare Workers" /></a>
    <img src="https://img.shields.io/badge/Claude-D97757?logo=claude&logoColor=white" alt="Claude" />  <img src="https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white" alt="Next.js" />  <img src="https://img.shields.io/badge/Cloudflare-F38020?logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" /> <img src="https://img.shields.io/badge/shadcn%2Fui-000000?logo=shadcnui&logoColor=white" alt="shadcn/ui" /><a href="https://grab.js.org"><img src="https://img.shields.io/badge/%F0%9F%91%8F%20grab--url-beige" alt="grab.js.org" /></a>
</p>


 Debate-ai is an all-in-one competitive speech and debate platform that combines round tools, practice, research, and tournament features. Its FIAT interface offers format-specific flows (PF, LD, Policy, NDT), timers, a recorder, shareable round links, and AI judge decisions based on your saved paradigms and flow summaries. You can also run timed practice rounds against 13 AI opponent personas for a scored result, with prep and coaching workspaces to support them. The research side includes about 3,600 debate videos (roughly 2,700 rounds and 900 lectures) and a crowdsourced card library with full-text search, AI analysis, and source verification. The REASON editor adds structured outlines, lossless .docx round-tripping, real-time collaboration, and AI tools like a card cutter and research chat. Tournament features cover live Tabroom search, pairings and results, hosting, judge paradigms, and rankings back to 2015-16 with Elo ratings and a matchup simulator. The platform is also available through a Chrome extension, desktop and Android apps, and an MCP server for Claude, ChatGPT, or Cursor. It is built on Next.js and shadcn/ui on Cloudflare Workers, with an API, an npm client, a File Market, Prediction Markets, forums, quests, and leaderboards. Documentation lives at debate-ai.com/docs, and community support runs through Discord and GitHub Discussions.


<p align="center">
    <img src="https://i.imgur.com/eIQB4Sp.png" width="300">
</p>

### 🎥 [LEARN](https://debate-ai.com/videos): Lectures from Educators, Archive of Rounds & Notes

- **3,600 debate videos**: about 2,700 recorded rounds and 900 lectures, free to watch
- **Every format**: ~1,450 college, ~525 Policy, ~510 Public Forum, and ~350 Lincoln-Douglas videos
- **~230 hand-picked top videos**: the highest-value rounds and lectures to study first
- **Search and filter** by title, channel, year, or view count
- **Keep watching while you work**: a persistent YouTube player with picture-in-picture


<p align="center">
    <img src="https://i.imgur.com/VbJF0Bx.png" width="300">
</p>

### 📚 [CARDS](https://debate-ai.com/research/cards): Crowdsourced Annotated Research for Debating Solutions

- **Full-text search** over millions of research quotes, in summaries, cites, highlighted text, or the full card
- **Scout what teams read**: filter by school, team, tournament, event, or year, and sort by how often a card was read in speeches
- **AI analysis per card**: summaries, logic flaws, and warrant extensions
- **Three reading modes**: plain text, highlighted, and underlined
- **Read the source beside the card**: pull the full article with a formatted citation, and see at a glance whether the link still works
- **[Research Agents](https://debate-ai.com/research/agents)**: the quick-search research agents, opened beside the main sidebar
- **[Research Workspace](https://debate-ai.com/research)**: one page for topic coverage, the prep room, task routing, peer review, and round prep (briefings, scout-to-strategy, opponent and judge profiles)

<p align="center">
    <img src="https://i.imgur.com/6GGd87d.png" width="300">
</p>

### ⚖️ [FIAT](https://debate-ai.com/debate): Forum for Issue Analysis on Topic

- **Flow spreadsheet**: format-specific speech columns for PF, LD, Policy, and NDT, with inline editing and split view
- **Shareable rounds**: every round gets a permanent link, and judges and teammates can be invited to it
- **[Speech docs](https://debate-ai.com/speech-documents)**: send evidence into your speech doc as you prep and speak
- **Timers and recording**: format-aware speech and prep timers, plus an in-round recorder
- **[AI Judge Decision](https://debate-ai.com/practice/judge-decision)**: a decision grounded in the round's saved judge paradigm and flow summary
- **Saved rounds**: flows sync to your account, with round history and export

### 🤖 [Practice vs AI](https://debate-ai.com/practice/versus-ai): Debate an AI Opponent

- **Full timed rounds**: opening statements, cross-examination, and closing statements, ending in an AI-judged scorecard
- **13 opponent personas** across difficulty levels from Easy to Legends
- **Your topic, your arguments**: use the current topic or write your own resolution, then choose exactly which arguments each side runs
- **[Coach Workspace](https://debate-ai.com/coaching)**: AI coach mode, coaching programs, a team calendar, and coach materials

<p align="center">
    <img width="300" src="https://i.imgur.com/gQMOvHF.png" />
</p>

### 📝 [REASON](https://debate-ai.com/research/docs): Research Editor for Annotated Summaries in Outline Notation

Built on **[Debate Editor](https://github.com/debate/debate-editor)**, a ProseMirror engine. See the [full feature list](./packages/debate-editor/README.md#debate-editor-features).

- **Research chat beside your docs**: search the web and ask about your sources in tabs next to the document (formerly STREAM)
- **Structured outlines**: pockets, hats, blocks, tags, cards, and analytics as first-class parts of the document
- **Lossless `.docx` round-trip**: open and save Verbatim Word files, including encrypted and damaged ones
- **Real-time collaboration** with share codes, invite links, and version recovery
- **Built for the round**: mark a live speech doc and send cards to it, or straight to a flow column
- **AI tools**: a card cutter, AI citations, translation, and ask-about-selection
- **Command bar**: one search across cards, commands, settings, and files

### 🏆 Tournaments & Rankings

- **[Tournaments](https://debate-ai.com/tournaments)**: search live Tabroom tournaments by name, state, circuit, or event, then follow invitations, pairings, and results
- **Host your own** tournament on the site, and read judge paradigms before the round
- **[Team Rankings](https://debate-ai.com/rank)**: every season since 2015-16 for PF, LD, Policy, and college, with Elo ratings, TOC bids, and aff/neg win rates
- **Team and school pages** with a matchup simulator

### 🧩 Take It With You

- **[Chrome extension](https://chromewebstore.google.com/detail/noecbaibfhbmpapofcdkgchfifmoinfj)**: read any article, PDF, or YouTube transcript in an on-page panel, check whether a page has already been cut, search any selection, and run the editor offline
- **[Desktop and Android apps](https://debate-ai.com/#downloads)**: Windows, macOS, Linux, and Android
- **[MCP server](https://debate-ai.com/docs/features/app-ui#mcp-server)**: give Claude, ChatGPT, or Cursor access to cards, videos, and your saved rounds

Looking for the File Market, Prediction Markets, News, Rules & Glossary, or quests and leaderboards? **[All Features](https://debate-ai.com/practice/features)** lists every tool.

## Contributing

```
npx git0 debate/ai
```
- Start developing locally, develop features, open ideas in discussions, and submit a PR!
- [API Reference](https://debate-ai.com/api) — Interactive Scalar docs generated from [`debate-openapi.yml`](./packages/debate-api-client/debate-openapi.yml) with [`debate-api-client`](./packages/debate-api-client) ([npm](https://www.npmx.dev/package/debate-api-client))
- Open questions and larger proposals belong in
[Discussions](https://github.com/debate/debate-ai.com/discussions); bugs and scoped work
belong in Issues.
- See [LICENSE.md](./LICENSE.md); third-party packages carry their own `LICENSE` and `THIRD-PARTY-NOTICES.md`.
- 🌟 Star this repo so it will grow and get new features!

