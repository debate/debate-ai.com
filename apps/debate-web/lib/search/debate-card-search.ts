/**
 * @fileoverview Query building and row mapping for the public card search.
 *
 * Split out of the `/api/search` route so the SQL it issues can be exercised
 * against a real database in tests. It has to be: the route previously matched
 * text with drizzle's `ilike`, which compiles to Postgres' `ILIKE` operator.
 * The card corpus lives in D1/SQLite, which has no such operator, so every
 * search with a term in it threw and was swallowed by the route's catch —
 * typing anything into the search box emptied the results list.
 *
 * SQLite's `LIKE` is already case-insensitive for ASCII, so plain `LIKE` is
 * the portable equivalent.
 *
 * @module lib/search/debate-card-search
 */

import { type SQL, and, asc, desc, or, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { shortCiteFromBlob } from "@debate-ai/card-parser/src/extractors/caselist-cites";
import {
  classifyCardSource,
  isSourceTypeAggregateSlug,
  outletMatchTerms,
  sourceTypeMatchFragments,
  type CardSourceType,
} from "@debate-ai/research-evidence/src/lib/card-source-browse";
import { debateCards, type CaselistDocumentRow, type YoutubeRoundVideo } from "@/lib/database/schema";
import { DUPLICATE_COUNT_INDEX, READ_COUNT_INDEX, RECENT_POPULAR_INDEX } from "./card-search-indexes";

/**
 * Escapes the wildcards `LIKE` would otherwise interpret in user input.
 *
 * Without this, a search for `100%` matches every card in the corpus and `_`
 * matches any character, neither of which is what was typed.
 *
 * @param value - Raw text from the search box or a filter field.
 * @returns The text with `\`, `%` and `_` escaped for use with `ESCAPE '\'`.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Case-insensitive "column contains this text" condition.
 *
 * @param column - The column to match against.
 * @param value - Text to look for anywhere in the column.
 * @returns A SQLite-compatible `LIKE` condition.
 */
export function contains(column: SQLiteColumn, value: string): SQL {
  return sql`${column} LIKE ${`%${escapeLikePattern(value)}%`} ESCAPE '\\'`;
}

/**
 * Matches text that falls somewhere inside a pair of markup tags.
 *
 * A coarse approximation — `LIKE` cannot pair an opening tag with its own
 * closing one — but it is the only handle the stored markup gives on
 * underlined text, which has no projection of its own the way highlighted
 * text has `spoken`.
 *
 * @param column - The markup column to match against.
 * @param value - Text to look for between the tags.
 * @param tag - Tag name, e.g. `"u"`.
 * @returns A SQLite-compatible `LIKE` condition.
 */
export function containsWithinTag(column: SQLiteColumn, value: string, tag: string): SQL {
  const pattern = `%<${tag}>%${escapeLikePattern(value)}%</${tag}>%`;
  return sql`${column} LIKE ${pattern} ESCAPE '\\'`;
}

/** Which projections of a card a query should be matched against. */
export interface CardSearchScope {
  /** Match only text the card highlights for reading. */
  searchHighlighted?: boolean;
  /** Match only text the card underlines. */
  searchUnderlined?: boolean;
  /** Match only the card's summary line. */
  searchSummaries?: boolean;
  /** Match only the outline path: pocket, hat and block titles. */
  searchBlockAndFileTitles?: boolean;
  /** Match every indexed field — the default when no scope is chosen. */
  searchAllText?: boolean;
}

/**
 * Matches cards whose first author's last name starts with `value`.
 *
 * The corpus has no author column, but a card's short cite leads with the
 * author's last name (`Chilton 18`). Matching the start of `cite` as a
 * case-insensitive range lets SQLite walk `idx_debate_cards_cite_nocase`
 * instead of scanning every card, which a `LIKE '%…%'` over `cite` would.
 *
 * @param value - Last name, or its first letters, as typed in the filter.
 * @returns A range condition on `cite`.
 */
export function authorCondition(value: string): SQL {
  const cite = sql`${debateCards.cite} COLLATE NOCASE`;
  return sql`${cite} >= ${value} AND ${cite} < ${`${value}\uffff`}`;
}

/** Everything the search endpoint filters a card list by. */
export interface CardSearchInput extends CardSearchScope {
  /** Raw search term; blank means "no text constraint". */
  query?: string;
  /** Season year, as either `"2024"` or `"24"`. */
  year?: string;
  /** School name fragment. */
  school?: string;
  /** Debater name fragment; unsupported by the current schema. */
  team?: string;
  /** Tournament name fragment. */
  tournament?: string;
  /** Last name (or start of one) of a card's first author. */
  author?: string;
  /** Debate format, where `"all"` means no constraint. */
  event?: string;
  /**
   * Outlet browse slug (`nytimes`, `slate`) or host fragment. Matches
   * `source_url` and cite text against that outlet's domains and aliases.
   */
  source?: string;
  /**
   * Source-type aggregation (`books`, `journals`, `news`). Prefer this over
   * stuffing the type name into {@link CardSearchInput.source}.
   */
  sourceType?: string;
}

/**
 * Builds the text-matching half of a card search.
 *
 * @param query - Trimmed, non-empty search term.
 * @param scope - Which projections of a card to match against.
 * @returns A condition matching any in-scope field, or `undefined` when the
 *   chosen scope has nothing to match against.
 */
function buildTextCondition(query: string, scope: CardSearchScope): SQL | undefined {
  const scoped =
    scope.searchHighlighted ||
    scope.searchUnderlined ||
    scope.searchSummaries ||
    scope.searchBlockAndFileTitles;

  if (!scoped || scope.searchAllText) {
    return or(
      contains(debateCards.summary, query),
      contains(debateCards.fulltext, query),
      contains(debateCards.tag, query),
      contains(debateCards.pocket, query),
      contains(debateCards.hat, query),
      contains(debateCards.block, query),
      contains(debateCards.cite, query),
      contains(debateCards.fullcite, query),
      contains(debateCards.markup, query),
    );
  }

  const conditions: SQL[] = [];
  // `spoken` is the dump's highlighted-text projection, so a highlight-scoped
  // search is an ordinary match against it rather than a guess at where the
  // <mark> tags fall around the term in `markup`.
  if (scope.searchHighlighted) conditions.push(contains(debateCards.spoken, query));
  if (scope.searchUnderlined) conditions.push(containsWithinTag(debateCards.markup, query, "u"));
  if (scope.searchSummaries) conditions.push(contains(debateCards.summary, query));
  if (scope.searchBlockAndFileTitles) {
    conditions.push(contains(debateCards.pocket, query));
    conditions.push(contains(debateCards.hat, query));
    conditions.push(contains(debateCards.block, query));
  }
  return conditions.length > 0 ? or(...conditions) : undefined;
}

/**
 * Builds the `where` clause for a card search.
 *
 * @param input - Search term, scope and filters from the request.
 * @returns The combined condition, or `undefined` when nothing constrains the
 *   query and the whole corpus should be returned.
 */
export function buildCardSearchWhere(input: CardSearchInput): SQL | undefined {
  const conditions: SQL[] = [];

  const query = (input.query ?? "").trim();
  if (query) {
    const textCondition = buildTextCondition(query, input);
    if (textCondition) conditions.push(textCondition);
  }

  const year = (input.year ?? "").trim();
  if (year) {
    // The dump stores the season as two digits on some shards and four on
    // others, so either form of the filter has to match either form of the
    // stored value.
    const digits = year.replace(/\D/g, "");
    const forms = new Set([year, digits]);
    if (digits.length === 2) forms.add(`20${digits}`);
    if (digits.length === 4) forms.add(digits.slice(2));
    conditions.push(
      or(...[...forms].map((form) => sql`CAST(${debateCards.year} AS TEXT) = ${form}`)) as SQL,
    );
  }

  const school = (input.school ?? "").trim();
  if (school) conditions.push(contains(debateCards.caselistDisplayName, school));

  // The corpus has no per-debater column, so a name filter can only be honest
  // about matching nothing.
  if ((input.team ?? "").trim()) conditions.push(sql`1 = 0`);

  const tournament = (input.tournament ?? "").trim();
  if (tournament) conditions.push(contains(debateCards.caselistDisplayName, tournament));

  const author = (input.author ?? "").trim();
  if (author) conditions.push(authorCondition(author));

  const event = (input.event ?? "").trim();
  if (event && event !== "all") {
    conditions.push(sql`LOWER(${debateCards.event}) = LOWER(${event})`);
  }

  const sourceType = (input.sourceType ?? "").trim().toLowerCase();
  if (sourceType && isSourceTypeAggregateSlug(sourceType)) {
    const typeCondition = sourceTypeCondition(sourceType);
    if (typeCondition) conditions.push(typeCondition);
  }

  const source = (input.source ?? "").trim();
  if (source) {
    const outletCondition = sourceOutletCondition(source);
    if (outletCondition) conditions.push(outletCondition);
  }

  if (conditions.length === 0) return undefined;
  return and(...conditions) as SQL;
}

/** FTS5 `unicode61` word characters, matching `card-fts.ts`. */
const SOURCE_WORD = /[\p{L}\p{N}]+/gu;

/** Host / URL characters we are willing to inline as a SQL literal. */
const SOURCE_URL_SAFE = /^[a-z0-9][a-z0-9._~:/-]*$/;

/**
 * Quotes text as one FTS5 string. Bound parameters do not escape FTS syntax,
 * so every source token is quoted the same way `card-fts.ts` quotes a search.
 */
function sourceFtsLiteral(text: string): string {
  return `"${text.replaceAll('"', '""')}"`;
}

/**
 * One FTS5 `MATCH` over `cite` and `fullcite` for every source term.
 *
 * Production `EXPLAIN QUERY PLAN` of the old `LIKE '%…%'` source filter was
 * `SCAN debate_cards USING INDEX idx_debate_cards_duplicate_count`: SQLite
 * walked every card looking for a substring. The inverted index answers the
 * cite half without reading a card that does not match.
 *
 * @returns The MATCH expression, or `""` when no term has a word.
 */
function sourceCiteFtsMatch(terms: string[]): string {
  const parts: string[] = [];
  for (const term of terms) {
    const words = term.match(SOURCE_WORD);
    if (!words || words.length === 0) continue;
    parts.push(
      words.length === 1 ? sourceFtsLiteral(words[0]!) : sourceFtsLiteral(words.join(" ")),
    );
  }
  if (parts.length === 0) return "";
  return `{cite fullcite} : (${parts.join(" OR ")})`;
}

/** Cards whose cite or full cite matches {@link sourceCiteFtsMatch}. */
function sourceCiteFtsCondition(terms: string[]): SQL | undefined {
  const match = sourceCiteFtsMatch(terms);
  if (!match) return undefined;
  return sql`${debateCards.id} IN (SELECT rowid FROM debate_cards_fts WHERE debate_cards_fts MATCH ${match})`;
}

/**
 * Range match on `source_url` that SQLite can SEARCH on
 * `idx_debate_cards_source_url`. `LIKE 'https://…%'` cannot: D1's `LIKE` is
 * case-insensitive, so the prefix optimisation never fires and the plan is a
 * covering-index scan.
 */
function sourceUrlPrefixRange(prefix: string): SQL | undefined {
  const normalized = prefix.trim().toLowerCase();
  if (!normalized || !SOURCE_URL_SAFE.test(normalized)) return undefined;
  const upper = `${normalized}\uffff`;
  return sql`(${debateCards.sourceUrl} >= ${sql.raw(`'${normalized.replace(/'/g, "''")}'`)} AND ${debateCards.sourceUrl} < ${sql.raw(`'${upper.replace(/'/g, "''")}'`)})`;
}

/**
 * Common absolute-URL prefixes for a host or host fragment.
 *
 * An unknown slug such as `migrationpolicy` becomes `https://migrationpolicy`
 * and `https://www.migrationpolicy`, which the range match treats as a prefix
 * of `https://www.migrationpolicy.org/…`.
 */
function sourceUrlPrefixes(host: string): string[] {
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return [];
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return [trimmed];
  const bare = trimmed.replace(/^www\./, "");
  return [`https://${bare}`, `https://www.${bare}`, `http://${bare}`, `http://www.${bare}`];
}

/** True when a source term can appear as a URL host or path fragment. */
function isSourceUrlTerm(term: string): boolean {
  return /[./]/.test(term) || !/\s/.test(term);
}

/**
 * Indexed source match: FTS on the cite fields, plus URL prefix ranges.
 *
 * Outlet matches are wrapped as `id IN (SELECT id FROM debate_cards WHERE …)`
 * so a later `ORDER BY duplicate_count DESC LIMIT 40` cannot make SQLite walk
 * `idx_debate_cards_duplicate_count` and probe the OR for every card.
 * Production `EXPLAIN QUERY PLAN` of `/source/slate` did exactly that
 * (`SCAN debate_cards USING INDEX idx_debate_cards_duplicate_count`, ~5 s,
 * 31k rows read). The wrapped inner query has no ORDER BY, so SQLite uses
 * MULTI-INDEX OR (FTS + prefix SEARCH) — the same slate query then read
 * ~4k rows in ~120 ms.
 *
 * Type aggregations (`journals`, `news`, `books`) stay unwrapped. Those
 * matches cover a large share of the most-read cards, so the duplicate-count
 * walk can stop after 40 hits (~0.5 s / 30k rows for journals). Wrapping
 * them forces MULTI-INDEX OR to collect every matching id first (journals:
 * ~4.5 s / 195k rows).
 *
 * @param terms - Domains, cite aliases, or type fragments.
 * @param wrap - When true, hide the OR inside an id subquery.
 */
function sourceMatchCondition(terms: string[], wrap = true): SQL | undefined {
  const unique = [...new Set(terms.map((term) => term.trim()).filter(Boolean))];
  if (unique.length === 0) return undefined;
  const parts: SQL[] = [];
  const cite = sourceCiteFtsCondition(unique);
  if (cite) parts.push(cite);
  const seenPrefixes = new Set<string>();
  for (const term of unique) {
    if (!isSourceUrlTerm(term)) continue;
    for (const prefix of sourceUrlPrefixes(term)) {
      const key = prefix.trim().toLowerCase();
      if (!key || seenPrefixes.has(key)) continue;
      seenPrefixes.add(key);
      const range = sourceUrlPrefixRange(prefix);
      if (range) parts.push(range);
    }
  }
  const match = balancedOr(parts);
  if (!match) return undefined;
  if (!wrap) return match;
  return sql`${debateCards.id} in (select ${debateCards.id} from ${debateCards} where ${match})`;
}

/**
 * Matches cards whose `source_url` or cite names an outlet slug.
 *
 * @param slug - Browse slug such as `nytimes` or a bare host fragment.
 */
function sourceOutletCondition(slug: string): SQL | undefined {
  const { domains, aliases } = outletMatchTerms(slug);
  return sourceMatchCondition([...domains, ...aliases]);
}

/**
 * OR-combines conditions as a balanced tree.
 *
 * D1 compiles SQLite with `SQLITE_MAX_EXPR_DEPTH` 100, and a comparison
 * fails when the tree is deeper than that (`Expression tree is too large
 * (maximum depth 100)`). drizzle's `or(...)` emits a left-associative
 * `a OR b OR c OR …` chain, one level per term. A balanced tree matches
 * the same rows at logarithmic depth.
 */
function balancedOr(parts: SQL[]): SQL | undefined {
  if (parts.length === 0) return undefined;
  let level = parts;
  while (level.length > 1) {
    const next: SQL[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i]!;
      const right = level[i + 1];
      next.push(right ? sql`(${left} or ${right})` : left);
    }
    level = next;
  }
  return level[0];
}

/**
 * Matches cards that classify into a source-type aggregation page.
 *
 * @param type - `books` | `journals` | `news`.
 */
function sourceTypeCondition(type: CardSourceType): SQL | undefined {
  const fragments = sourceTypeMatchFragments(type)
    .map((fragment) => fragment.trim())
    .filter(Boolean);
  if (fragments.length === 0) return undefined;
  return sourceMatchCondition(fragments, false);
}

/** Search-scope flags, read off a request's query string. */
export function readSearchScope(params: URLSearchParams): CardSearchScope {
  return {
    searchHighlighted: params.get("searchHighlighted") === "1",
    searchUnderlined: params.get("searchUnderlined") === "1",
    searchSummaries: params.get("searchSummaries") === "1",
    searchBlockAndFileTitles: params.get("searchBlockAndFileTitles") === "1",
    searchAllText: params.get("searchAllText") === "1",
  };
}

/** Maps the three outline levels a pocket/hat/block triple represents. */
const CATEGORY_MAP: Record<string, string> = {
  DA: "DA",
  CP: "CP",
  K: "K",
  I: "I",
  T: "T",
  AFF: "I",
  NEG: "DA",
};

/**
 * Projects a stored card row into the shape the search UI renders.
 *
 * @param card - A `debate_cards` row.
 * @returns The search result the `/research/cards` interface expects.
 */
export function mapDebateCardToSearchResult(card: any): any {
  const pocket = card.pocket || "";
  const hat = card.hat || "";
  const block = card.block || "";
  const argBlock = [pocket, hat, block].filter(Boolean).join(" > ") || card.tag || "Untitled";

  const fulltext = card.fulltext || "";
  const markup = card.markup || "";
  const html = markup || fulltext || "";

  const wordCount = card.textLength > 0 ? Math.round(card.textLength / 5) : 0;
  const highlightLength = (markup.match(/<mark>/gi) || []).length * 50;

  // Prefer a real short cite (`Author YY`) from the Verbatim / curly-brace
  // parser so list rows and the quote panel do not dump the whole bracket.
  const citeBlob = card.cite || card.fullcite || "";
  const citeShort =
    shortCiteFromBlob(citeBlob) ||
    (citeBlob ? citeBlob.split(".")[0]?.substring(0, 80) || citeBlob.substring(0, 80) : "");

  const caselist = card.caselistDisplayName || "";
  const school = caselist || "Unknown";
  const tournament = caselist || "Unknown";

  const category = pocket ? CATEGORY_MAP[pocket.toUpperCase()] || "DA" : "DA";
  const sourceClass = classifyCardSource({
    sourceUrl: card.sourceUrl,
    cite: card.cite || card.fullcite || "",
    fullcite: card.fullcite || "",
  });

  return {
    id: card.id,
    category,
    researchField: pocket || "General",
    argBlock,
    summary: card.summary || card.spoken || fulltext.substring(0, 200) || "",
    cite_short: citeShort,
    cite: card.cite || card.fullcite || "",
    // The dump's `duplicateCount` is how many rounds the card was read in
    // across the corpus, which is exactly what "read N×" and "Most read" mean.
    readCount: Number(card.duplicateCount) || 0,
    highlightLength,
    textLength: card.textLength || 0,
    word_count: wordCount,
    html,
    tag: card.tag || "",
    year: String(card.year || ""),
    page: "",
    school,
    team: "",
    side: card.side || "",
    tournament,
    round: "",
    event: card.event || "CX",
    // The URL the citation names, as extracted at import, and — once the
    // admin URL recheck has reached the card — whether it still opens.
    ...(card.sourceUrl ? { sourceUrl: card.sourceUrl } : {}),
    ...(card.urlCheck ? { urlCheck: card.urlCheck } : {}),
    // Browse flags for `/source/{slug}` pages and source-type filters.
    sourceType: sourceClass.sourceType,
    ...(sourceClass.sourceOutlet ? { sourceOutlet: sourceClass.sourceOutlet } : {}),
  };
}

/** What a search lists: cards, outline documents, or round videos. */
export type SearchKind = "quotes" | "outlines" | "debates";

/**
 * Reads which kind of upload the sidebar's Quotes / Outlines / Debates toggle
 * asked for. The sidebar sends at most one of the three flags; `null` means no
 * toggle is on and the request is an ordinary card search.
 *
 * @param params - The request's query string.
 */
export function readSearchKind(params: URLSearchParams): SearchKind | null {
  if (params.get("searchOutlines") === "1") return "outlines";
  if (params.get("searchRoundSpeeches") === "1") return "debates";
  if (params.get("searchQuotes") === "1") return "quotes";
  return null;
}

/** Epoch-seconds or Date column value as a `YYYY-MM-DD` day, or `""`. */
function uploadDay(value: Date | number | null | undefined): string {
  if (value == null) return "";
  const date = value instanceof Date ? value : new Date(value * 1000);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

/**
 * Projects an outline document (a caselist file) into the search result shape,
 * so the same list and viewer that show quotes show it.
 *
 * @param doc - A `caselist_documents` row.
 */
export function mapCaselistDocumentToSearchResult(doc: CaselistDocumentRow): any {
  const owner = [doc.school, doc.team].filter(Boolean).join(" ");
  const uploaded = uploadDay(doc.ingestedAt);
  return {
    id: doc.id,
    category: "Outline",
    researchField: doc.caselistLabel,
    argBlock: doc.archivePath,
    summary: `${doc.cardCount} cards · ${doc.caselistLabel}${uploaded ? ` · uploaded ${uploaded}` : ""}`,
    cite_short: owner,
    cite: `${owner} — ${doc.fileName}`,
    readCount: 0,
    highlightLength: 0,
    textLength: doc.html.length,
    word_count: Math.round(doc.html.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length),
    html: doc.html,
    tag: doc.fileName,
    year: "",
    page: "",
    school: doc.school,
    team: doc.team ?? "",
    side: doc.side ?? "",
    tournament: doc.caselistLabel,
    round: "",
    event: "",
  };
}

/**
 * Projects a round video into the search result shape. The viewer shows its
 * `html`, which carries the video link and description.
 *
 * @param video - A `youtube_round_videos` row.
 */
export function mapRoundVideoToSearchResult(video: YoutubeRoundVideo): any {
  const url = `https://www.youtube.com/watch?v=${video.id}`;
  const teams = [video.aff, video.neg].filter(Boolean).join(" vs ");
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return {
    id: video.id,
    category: "Debate",
    researchField: video.channel,
    argBlock: video.tournament || video.channel,
    summary: [teams, video.tournament, video.roundLevel].filter(Boolean).join(" · ") || video.channel,
    cite_short: video.channel,
    cite: `${video.channel}, ${video.publishedAt}`,
    readCount: video.views,
    highlightLength: 0,
    textLength: video.description.length,
    word_count: 0,
    html: `<p><a href="${url}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a></p><p>${escape(video.description).replace(/\n/g, "<br>")}</p>`,
    tag: video.title,
    year: video.publishedAt.slice(2, 4),
    page: "",
    school: "",
    team: "",
    side: "",
    tournament: video.tournament ?? "",
    round: video.roundLevel ?? "",
    event: "",
  };
}

/**
 * Newest-imported-first ordering for the Quotes toggle: the dump's own
 * card ids grow with every import, so walking the rowid backwards is
 * the same order as `imported_at DESC, id DESC` — but needs no index
 * at all, which keeps the browse fast on a database where the sort
 * indexes have not been built yet.
 */
export function buildRecentCardOrderBy(): SQL[] {
  return [desc(debateCards.id)];
}

/**
 * Newest season first, then highest id: an order `idx_debate_cards_year` (an
 * index on `year`, with the rowid as its implicit last column) serves by
 * walking backwards, so a `LIMIT` stops the scan after that many cards.
 */
export function buildIndexedFallbackOrderBy(): SQL[] {
  return [desc(debateCards.year), desc(debateCards.id)];
}

/**
 * Database ordering for sorts that must rank the whole corpus.
 *
 * The route caps a search at a fixed number of rows, so sorting only in
 * memory would rank whichever rows happened to come back first. "Most
 * read" and "Recent & Popular" order in SQL so the top of the list
 * really is the most-read and the most recent cards. Both read an index
 * (`duplicate_count`, or `year` for the recency half), so neither sorts
 * the whole table.
 *
 * When `indexes` (the index names that exist, from `cardSortIndexes`) lacks
 * the index a sort needs, the order falls back to `year DESC, id DESC`, which
 * SQLite walks on `idx_debate_cards_year` without sorting anything; the
 * route's in-memory `sortSearchResults` then orders that page. Ordering by a
 * missing index sorts the whole corpus, which on production's database ran for
 * tens of seconds per search and overloaded D1 for every other route.
 *
 * @param sortBy - Sort expression such as `"readCount:desc"`.
 * @param indexes - Names of the indexes on `debate_cards`; omit to assume all exist.
 * @returns ORDER BY terms, empty when the database order should stand.
 */
export function buildCardSearchOrderBy(sortBy: string, indexes?: ReadonlySet<string>): SQL[] {
  const [field, order] = sortBy.split(":");
  const direction = order === "asc" ? asc : desc;
  const has = (name: string) => !indexes || indexes.has(name);
  if (field === "readCount") {
    if (!has(READ_COUNT_INDEX) && !has(DUPLICATE_COUNT_INDEX)) return buildIndexedFallbackOrderBy();
    return [direction(debateCards.duplicateCount), asc(debateCards.id)];
  }
  if (field === "recentPopular") {
    if (!has(RECENT_POPULAR_INDEX)) return buildIndexedFallbackOrderBy();
    // Most recent season first, then the cards read the most within it,
    // newest card last of the ties. `year` is indexed, so the walk
    // starts at the current season instead of scanning the corpus.
    return [desc(debateCards.year), desc(debateCards.duplicateCount), desc(debateCards.id)];
  }
  return [];
}

/**
 * Sorts mapped results by the UI's `field:direction` sort expression.
 *
 * `_text_match` has no score to sort by in a `LIKE` search, so it leaves the
 * database order alone. "Recent & Popular" compares season year first and
 * read count second; the sort is stable, so the `id` tiebreak the SQL
 * ordering applied is kept for cards that are equal on both.
 *
 * @param results - Mapped search results, sorted in place.
 * @param sortBy - Sort expression such as `"year:desc"`.
 * @returns The same array, for chaining.
 */
export function sortSearchResults(results: any[], sortBy: string): any[] {
  const [field, order] = sortBy.split(":");

  if (field === "recentPopular") {
    // The comparison below orders descending; ascending flips it.
    const sign = order === "asc" ? -1 : 1;
    return results.sort((a, b) =>
      sign * ((Number.parseInt(b.year) || 0) - (Number.parseInt(a.year) || 0)) ||
      sign * ((Number(b.readCount) || 0) - (Number(a.readCount) || 0)),
    );
  }

  const readers: Record<string, (result: any) => number> = {
    readCount: (result) => Number(result.readCount) || 0,
    year: (result) => Number.parseInt(result.year) || 0,
    highlightLength: (result) => Number(result.highlightLength) || 0,
  };

  const read = readers[field];
  if (!read) return results;
  return results.sort((a, b) => (order === "asc" ? read(a) - read(b) : read(b) - read(a)));
}
