#!/usr/bin/env node
/**
 * Keeps the "AI Debate Era" changelog on the /docs/features/history page up to
 * date from git history.
 *
 *  - Git owns every number: month headings ("— N commits") and the Debate AI
 *    commit-total chart row are computed from `git log --no-merges`.
 *  - The model (OpenRouter) only writes prose: the bold intro line and the
 *    bullet list of each month that received new commits.
 *  - The last processed commit is stored in an MDX comment
 *    (`changelog-sync: <sha>` inside a JSX comment) under "# Changelog", so each run only
 *    reads the history added since the previous update.
 *
 * Usage:
 *   node scripts/update-history-changelog.mjs [--dry-run] [--file <mdx>]
 *     [--git-log-file <tsv>] [--head-sha <sha>] [--now <ISO date>]
 *     [--model <openrouter model id>] [--batch-size <n>]
 *
 * Env: OPENROUTER_API_KEY (required unless --dry-run), OPENROUTER_MODEL,
 *      OPENROUTER_BASE_URL (default https://openrouter.ai/api/v1),
 *      GITHUB_OUTPUT (when set, `changed` and `summary` are written to it).
 *
 * --git-log-file reads a fixture instead of running git. One commit per line,
 * newest first, tab separated: <sha> <YYYY-MM-DD> <author> <subject>
 * (the same shape as `git log --no-merges --date=format:%Y-%m-%d
 * --format='%H%x09%ad%x09%an%x09%s'`).
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const DEFAULT_FILE =
  "packages/debate-help-docs/content/docs/features/history.mdx";
export const BOT_SUBJECT_PREFIX = "docs(history): auto-update changelog";
export const DEFAULT_MODEL = "anthropic/claude-sonnet-4.5";
const MARKER_RE = /\{\/\*\s*changelog-sync:\s*([0-9a-f]{7,40})\s*\*\/\}/i;
const ERA_HEADING = /^# AI Debate Era\b/;
const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December",
];
const MONTH_ABBR = MONTHS.map((m) => m.slice(0, 3));
const MONTH_HEADING_RE =
  /^## ([A-Za-z]+) (\d{4})(?: \([^)]*\))? — ([\d,]+) commits?\s*$/;
const COMMIT_COUNT_IN_PROSE_RE = /\b\d[\d,]*\s+commits?\b/i;
const NOISE_SUBJECT_RE = /^(Merge\b|Revert "Merge)/i;

export function parseArgs(argv) {
  const opts = { dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${a}`);
      return v;
    };
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--file") opts.file = next();
    else if (a === "--git-log-file") opts.gitLogFile = next();
    else if (a === "--head-sha") opts.headSha = next();
    else if (a === "--now") opts.now = next();
    else if (a === "--model") opts.model = next();
    else if (a === "--batch-size") opts.batchSize = Number(next());
    else if (a === "--help" || a === "-h") opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

const monthKey = (year, monthIndex) =>
  `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
const keyLabel = (key) => {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
};
const formatCount = (n) => n.toLocaleString("en-US");

export function parseGitLog(text) {
  return text
    .split("\n")
    .filter((l) => l.trim())
    .map((line) => {
      const [sha, date, author, ...rest] = line.split("\t");
      return { sha, date, author, subject: rest.join(" ").trim() };
    })
    .filter((c) => c.sha && /^\d{4}-\d{2}-\d{2}$/.test(c.date));
}

const isBotCommit = (c) => c.subject.startsWith(BOT_SUBJECT_PREFIX);

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
}

export function loadHistory(opts, marker) {
  if (opts.gitLogFile) {
    const commits = parseGitLog(readFileSync(opts.gitLogFile, "utf8"));
    const headSha = opts.headSha ?? commits[0]?.sha;
    let sinceShas = null;
    if (marker) {
      const idx = commits.findIndex((c) => c.sha.startsWith(marker));
      if (idx >= 0) sinceShas = new Set(commits.slice(0, idx).map((c) => c.sha));
    }
    return { commits, headSha, sinceShas };
  }
  const commits = parseGitLog(
    git([
      "log",
      "--no-merges",
      "--date=format:%Y-%m-%d",
      "--format=%H%x09%ad%x09%an%x09%s",
    ]),
  );
  const headSha = opts.headSha ?? git(["rev-parse", "HEAD"]).trim();
  let sinceShas = null;
  if (marker) {
    try {
      git(["cat-file", "-e", `${marker}^{commit}`]);
      sinceShas = new Set(
        git(["rev-list", "--no-merges", `${marker}..${headSha}`])
          .split("\n")
          .filter(Boolean),
      );
    } catch {
      sinceShas = null;
    }
  }
  return { commits, headSha, sinceShas };
}

/** Split the page around the AI Debate Era section and parse its months. */
export function parsePage(src) {
  const lines = src.split("\n");
  const eraStart = lines.findIndex((l) => ERA_HEADING.test(l));
  if (eraStart < 0) throw new Error('Could not find the "# AI Debate Era" heading');
  let eraEnd = lines.findIndex((l, i) => i > eraStart && /^# /.test(l));
  if (eraEnd < 0) eraEnd = lines.length;

  const sections = [];
  let current = null;
  const preamble = [];
  for (let i = eraStart + 1; i < eraEnd; i++) {
    const line = lines[i];
    const m = MONTH_HEADING_RE.exec(line);
    if (m && MONTHS.includes(m[1])) {
      current = {
        key: monthKey(Number(m[2]), MONTHS.indexOf(m[1])),
        headingLine: line,
        suffixed: /\(([^)]*)\)/.test(line),
        count: Number(m[3].replace(/,/g, "")),
        body: [],
      };
      sections.push(current);
    } else if (/^#{1,2} /.test(line)) {
      throw new Error(`Unrecognized heading inside the AI Debate Era section: ${line}`);
    } else if (current) current.body.push(line);
    else preamble.push(line);
  }
  return {
    before: lines.slice(0, eraStart + 1),
    preamble,
    sections,
    after: lines.slice(eraEnd),
  };
}

export function parseBody(bodyLines) {
  const intro = [];
  const bullets = [];
  let seenBullet = false;
  for (const line of bodyLines) {
    if (/^- /.test(line)) {
      seenBullet = true;
      bullets.push(line.slice(2).trim());
    } else if (!seenBullet && line.trim()) intro.push(line.trim());
  }
  return { intro: intro.join("\n\n"), bullets };
}

export function renderBody({ intro, bullets }) {
  return ["", intro, "", ...bullets.map((b) => `- ${b}`), ""];
}

export function renderHeading(key, count, isCurrent) {
  return `## ${keyLabel(key)}${isCurrent ? " (so far)" : ""} — ${formatCount(count)} commits`;
}

function renderChartRow(key, count) {
  const [y, m] = key.split("-");
  const label = `${MONTH_ABBR[Number(m) - 1]} ${y}`;
  const eighths = Math.max(1, Math.round((count / 50) * 8));
  const partial = ["", "▏", "▎", "▍", "▌", "▋", "▊", "▉"][eighths % 8];
  const bar = "█".repeat(Math.floor(eighths / 8)) + partial;
  return `${label.padEnd(8)}${formatCount(count).padStart(8)}  ${bar}`;
}

/** Update (or insert in date order) month rows in the first code fence under "### Debate AI". */
export function updateChart(lines, counts) {
  const start = lines.findIndex((l) => /^###\s+Debate AI\s*$/.test(l));
  if (start < 0) return lines;
  const open = lines.findIndex((l, i) => i > start && l.startsWith("```"));
  if (open < 0) return lines;
  const out = lines.slice();
  const rowRe = /^([A-Z][a-z]{2}) (\d{4})\s/;
  const closeIndex = () => out.findIndex((l, i) => i > open && l.startsWith("```"));
  for (const key of [...counts.keys()].sort()) {
    const close = closeIndex();
    if (close < 0) return lines;
    const row = renderChartRow(key, counts.get(key));
    let existing = -1;
    let insertAfter = open;
    for (let i = open + 1; i < close; i++) {
      const m = rowRe.exec(out[i]);
      if (!m) continue;
      const rowKey = monthKey(Number(m[2]), MONTH_ABBR.indexOf(m[1]));
      if (rowKey === key) existing = i;
      if (rowKey < key) insertAfter = i;
    }
    if (existing >= 0) out[existing] = row;
    else out.splice(insertAfter + 1, 0, row);
  }
  return out;
}

function buildPrompt({ key, existing, commits, isCurrent, styleExample }) {
  const system = [
    "You maintain the changelog on the Debate AI help-docs history page.",
    "You write prose and grouping only. NEVER write commit counts, commit totals or any invented numbers about the repository; the build system adds those.",
    "Style: short, user-facing, past-tense or noun-phrase bullets. Bold (**...**) the headline feature or phrase in each bullet. Group related commits into one bullet, lead each bullet with the product area when natural (e.g. 'Rankings:', 'Videos:', 'Settings:'). Skip pure refactors, CI, dependency bumps and internal chores unless users would notice them. Never mention commit hashes, authors, PR numbers or bot names.",
    "The intro is one or two sentences summarizing the month, with the main themes in bold, ending with a period.",
    'Reply with ONLY a JSON object: {"intro": string, "bullets": string[]}. Bullets contain no leading "- ". 4 to 14 bullets, most important first.',
  ].join("\n");
  const user = [
    `Month: ${keyLabel(key)}${isCurrent ? " (still in progress)" : ""}`,
    "",
    "Style example (a previous month, for tone and format only; do not copy its content):",
    styleExample || "(none)",
    "",
    "Current text for this month (may be empty). Keep still-accurate bullets, merge or reword where new commits extend them, and add new bullets for genuinely new user-facing work. The commits below may already be covered by the current text; do not duplicate them.",
    existing.intro || existing.bullets.length
      ? `${existing.intro}\n\n${existing.bullets.map((b) => `- ${b}`).join("\n")}`
      : "(empty: this month is new)",
    "",
    `New commits (${commits.length}), one per line as "date | subject":`,
    commits.map((c) => `${c.date} | ${c.subject.slice(0, 160)}`).join("\n"),
  ].join("\n");
  return { system, user };
}

export function parseModelJson(text) {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("Model reply contained no JSON object");
  const obj = JSON.parse(cleaned.slice(start, end + 1));
  if (typeof obj.intro !== "string" || !obj.intro.trim()) throw new Error("Model JSON is missing `intro`");
  if (!Array.isArray(obj.bullets) || obj.bullets.length < 1 || obj.bullets.length > 30)
    throw new Error("Model JSON `bullets` must be a non-empty array");
  const bullets = obj.bullets.map((b) => {
    if (typeof b !== "string" || !b.trim()) throw new Error("Model bullet is not a string");
    return b.replace(/^\s*[-*]\s+/, "").replace(/\s*\n\s*/g, " ").trim();
  });
  const intro = obj.intro.replace(/\s*\n\s*/g, " ").trim();
  for (const text of [intro, ...bullets]) {
    if (COMMIT_COUNT_IN_PROSE_RE.test(text))
      throw new Error(`Model wrote a commit count in prose: "${text.slice(0, 80)}"`);
  }
  return { intro, bullets };
}

export async function callOpenRouter({ system, user }, { apiKey, model, baseUrl, attempts = 3 }) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://debate-ai.com",
          "X-Title": "Debate AI history changelog",
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
      if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw new Error("OpenRouter reply had no message content");
      return parseModelJson(content);
    } catch (err) {
      lastError = err;
      if (attempt < attempts) await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw lastError;
}

function setOutput(name, value) {
  if (!process.env.GITHUB_OUTPUT) return;
  const delimiter = `EOF_${Math.random().toString(36).slice(2)}`;
  appendFileSync(process.env.GITHUB_OUTPUT, `${name}<<${delimiter}\n${value}\n${delimiter}\n`);
}

export async function run(opts, io = { log: console.log }) {
  const file = opts.file ?? DEFAULT_FILE;
  const src = readFileSync(file, "utf8");
  const markerMatch = MARKER_RE.exec(src);
  const marker = markerMatch?.[1] ?? null;
  const page = parsePage(src);
  if (!page.sections.length) throw new Error("No month sections found in the AI Debate Era section");

  const now = opts.now ? new Date(opts.now) : new Date();
  const currentKey = monthKey(now.getUTCFullYear(), now.getUTCMonth());

  const { commits: allCommits, headSha, sinceShas } = loadHistory(opts, marker);
  const commits = allCommits.filter((c) => !isBotCommit(c));

  const counts = new Map();
  for (const c of commits) {
    const key = c.date.slice(0, 7);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const latestPageKey = page.sections.map((s) => s.key).sort().at(-1);
  let fresh;
  let basis;
  if (sinceShas) {
    fresh = commits.filter((c) => sinceShas.has(c.sha));
    basis = `commits since last sync ${marker.slice(0, 9)}`;
  } else {
    fresh = commits.filter((c) => c.date.slice(0, 7) >= latestPageKey);
    basis = `no usable sync marker; rebuilding from ${keyLabel(latestPageKey)}`;
  }
  fresh = fresh.filter((c) => !NOISE_SUBJECT_RE.test(c.subject));
  io.log(`Basis: ${basis}. ${fresh.length} new commit(s) to summarize.`);

  const byMonth = new Map();
  for (const c of fresh) {
    const key = c.date.slice(0, 7);
    if (key > currentKey) continue;
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key).push(c);
  }
  const affected = [...byMonth.keys()].sort();

  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = opts.model ?? process.env.OPENROUTER_MODEL ?? DEFAULT_MODEL;
  const baseUrl = process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";
  const batchSize = opts.batchSize && opts.batchSize > 0 ? opts.batchSize : 250;
  const canCallModel = Boolean(apiKey);
  if (affected.length && !canCallModel && !opts.dryRun)
    throw new Error("OPENROUTER_API_KEY is not set");
  if (affected.length && !canCallModel)
    io.log("OPENROUTER_API_KEY not set: dry run will plan only and skip the model call.");

  const sectionByKey = new Map(page.sections.map((s) => [s.key, s]));
  const sortedSections = page.sections.slice();
  const newBodies = new Map();
  const touchedCountKeys = new Map();

  for (const key of affected) {
    const existingSection = sectionByKey.get(key);
    let state = existingSection ? parseBody(existingSection.body) : { intro: "", bullets: [] };
    const monthCommits = byMonth.get(key).slice().reverse(); // oldest first
    const prior = [...sortedSections].filter((s) => s.key < key).sort((a, b) => b.key.localeCompare(a.key))[0];
    const styleExample = prior ? prior.body.join("\n").trim().slice(0, 2500) : "";
    io.log(`${keyLabel(key)}: ${monthCommits.length} commit(s), ${Math.ceil(monthCommits.length / batchSize)} model call(s).`);
    if (!canCallModel) continue;
    for (let i = 0; i < monthCommits.length; i += batchSize) {
      const prompt = buildPrompt({
        key,
        existing: state,
        commits: monthCommits.slice(i, i + batchSize),
        isCurrent: key === currentKey,
        styleExample,
      });
      state = await callOpenRouter(prompt, { apiKey, model, baseUrl });
    }
    newBodies.set(key, state);
    touchedCountKeys.set(key, counts.get(key) ?? 0);
  }

  const out = [];
  const sections = new Map(page.sections.map((s) => [s.key, { ...s }]));
  for (const [key, state] of newBodies) {
    const existing = sections.get(key);
    sections.set(key, {
      key,
      body: renderBody(state),
      suffixed: existing?.suffixed ?? false,
      isNew: !existing,
    });
  }
  const ordered = [...sections.values()].sort((a, b) => b.key.localeCompare(a.key));
  for (const s of ordered) {
    const gitCount = counts.get(s.key);
    const isCurrent = s.key === currentKey;
    const needsRollover = s.suffixed && !isCurrent;
    if (!s.isNew && !newBodies.has(s.key) && !needsRollover) {
      out.push(s.headingLine, ...s.body);
      continue;
    }
    const count = gitCount ?? s.count ?? 0;
    if (needsRollover && !touchedCountKeys.has(s.key)) touchedCountKeys.set(s.key, count);
    out.push(renderHeading(s.key, count, isCurrent), ...s.body);
  }

  let after = page.after;
  after = updateChart(after, new Map([...touchedCountKeys].filter(([, n]) => n > 0)));

  const changedContent = newBodies.size > 0 || [...touchedCountKeys.keys()].length > 0;
  let before = page.before;
  const markerLine = `{/* changelog-sync: ${headSha} */}`;
  const changelogIdx = before.findIndex((l) => /^# Changelog\s*$/.test(l));
  before = before.filter((l) => !MARKER_RE.test(l));
  const markerAt = before.findIndex((l) => /^# Changelog\s*$/.test(l));
  if (markerAt >= 0) before.splice(markerAt + 1, 0, markerLine);
  else before.splice(Math.max(0, changelogIdx), 0, markerLine);

  let next;
  if (!changedContent) next = src;
  else {
    const preamble = page.preamble;
    next = [...before, ...preamble, ...out, ...after].join("\n");
    if (!next.endsWith("\n") && src.endsWith("\n")) next += "\n";
  }

  const changed = next !== src;
  const summary = changed
    ? `Updated ${[...touchedCountKeys.keys()].sort().map(keyLabel).join(", ")} from ${fresh.length} new commit(s) (${basis}).`
    : "No changelog changes.";
  io.log(changed ? summary : "Nothing to update; skipping.");

  if (changed) {
    if (opts.dryRun) {
      io.log("--dry-run: not writing. New content for changed sections:");
      for (const key of [...touchedCountKeys.keys()].sort().reverse()) {
        const s = sections.get(key);
        if (s) io.log(`\n${renderHeading(key, counts.get(key) ?? 0, key === currentKey)}${s.body.join("\n")}`);
      }
    } else writeFileSync(file, next);
  }
  setOutput("changed", String(changed && !opts.dryRun));
  setOutput("summary", summary);
  return { changed, summary, next, fresh: fresh.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]);
    process.exit(0);
  }
  run(opts).catch((err) => {
    console.error(`update-history-changelog failed: ${err.message}`);
    process.exit(1);
  });
}
