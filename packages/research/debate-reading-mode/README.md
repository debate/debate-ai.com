# @debate-ai/reading-mode

The host-independent half of the Debate AI browser extension's reading mode,
shared with the docs' Synergy Slayer Questions and Marks tools.

- `@debate-ai/reading-mode/highlights`: mark a selected passage as
  `<mark class="reader-highlight">`, remove marks, list the marked passages.
- `@debate-ai/reading-mode/marks`: toggle underlining, highlighting or short
  (secondary) highlighting on a selection (`toggleMark`, the docs' auto
  modes), reset to the page's own marks (`clearMarks`), remove every mark (`removeAllMarks`),
  including taking it off authored `debate-hl` marks; mark a quoted phrase
  (`markPhrase`); and the AI prompt that cuts a passage (`autoCutPrompt`,
  `parseAutoCut`).
- `@debate-ai/reading-mode/summary-tags`: a summary tag (an AI-suggested, reader-edited
  note) stored as `data-summary-tag` on the highlights it covers: find the highlights a
  selection touches (`summaryTargets`), set or remove the tag (`setSummaryTag`,
  `removeSummaryTag`), keep its derived attributes in step (`syncSummaryTags`: the end marker and the `data-summary-block` label the host draws as a gutter icon), and the
  prompt and reply parsing (`summaryPrompt`, `parseSummary`).
- `@debate-ai/reading-mode/questions`: the Ask and Questions prompts
  and reply parsing. Pass your own `generate({ system, prompt, maxTokens })`.
- `@debate-ai/reading-mode/sections`: load several rendered pages and keep one
  content element of each, to read a whole section as one document.
- `@debate-ai/reading-mode/export`: rendered HTML to Markdown (`htmlToMarkdown`),
  a cleaned copy (`exportableHtml`) and a standalone, printable HTML document
  (`standaloneHtmlDocument`), for the docs' Export menu.
- `@debate-ai/reading-mode/references`: find the source article of a bibliography
  entry. Pure logic shared by the docs' References panel and its server route:
  `describeReferenceCitation` (title, authors, year, publication, link),
  `isSafeArticleUrl` (the gate every URL passes before it is fetched),
  `referenceSearchQueries` and `rankSearchResults` (quick-search queries and
  ranking), and `verifyArticle` (accepts an extracted page only when its title
  and author match the entry, so a wrong article is never shown as the right one).
- `@debate-ai/reading-mode/favorites`: the references a reader starred in the
  docs' References panel, kept in `localStorage` (`docsFavoriteReferences`):
  `toggleFavoriteReference`, `readFavoriteReferences`, `removeFavoriteReference`
  and `subscribeFavoriteReferences`. The key is one of the app's account-synced
  tool collections, so a signed-in reader's favorites also reach their account.
  The app's Research Workspace lists them on its References tab
  (`FAVORITE_REFERENCES_PAGE_HREF`); `buildFavoriteReferenceOpenHref(id)` links
  to one favorite there, outlined, and `parseFavoriteReferenceId` checks an id.
- `@debate-ai/reading-mode/article-html`: `sanitizeArticleHtml`, an allowlist
  sanitizer for HTML extracted from the web, run in the browser before it is shown.

```ts
import { suggestQuestions } from "@debate-ai/reading-mode/questions"

const questions = await suggestQuestions(generate, { article: text, maxQuestions: 4 })
```
