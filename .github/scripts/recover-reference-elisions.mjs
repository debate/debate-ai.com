#!/usr/bin/env node
/**
 * Recovers the full original paragraphs behind the `[...]` elisions in the
 * Synergy Slayer References pages' quote cards (see `reference-elisions.mjs`
 * for what a rewritten card looks like).
 *
 * For every card whose quote holds `[...]` / `[…]`, the source is fetched from
 * the card's own link (or from the extra links in `reference-elision-sources.json`,
 * keyed `<paper-folder>#<entry number>`), reduced to text, and the quoted
 * pieces are located in it. A card is rewritten only when every piece is found,
 * in order; anything else is left as it is and listed with the reason.
 *
 * Usage:
 *   node .github/scripts/recover-reference-elisions.mjs [--write] [--file <references.mdx>]...
 *     [--only <entry number>]... [--cache-dir <dir>] [--sources <json>]
 *     [--report <json>] [--offline]
 *
 * Without --write it only reports. Pages are fetched once and cached in
 * --cache-dir (default a folder in the OS temp dir); --offline reads only the
 * cache. PDFs are read with `pdftotext` when installed, else pdfminer.six
 * (`python3 -m pip install pdfminer.six`). A source entry may also be
 * `file:<path>` for text saved by hand (`.html`, `.pdf` or plain text).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  applyRecoveries,
  hasElision,
  htmlToSourceText,
  isRecovered,
  markdownToSourceText,
  parseCards,
  plainToSourceText,
  recoverQuote,
} from "./reference-elisions.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const JOURNAL = "packages/debate-help-docs/content/docs/journal";
export const DEFAULT_FILES = [
  `${JOURNAL}/synergy-slayer-critiques/references.mdx`,
  `${JOURNAL}/synergy-slayer-critical-theory/references.mdx`,
  `${JOURNAL}/synergy-slayer-intrinsicness/references.mdx`,
  `${JOURNAL}/synergy-slayer-diversity-activism/references.mdx`,
];
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export function parseArgs(argv) {
  const opts = { write: false, files: [], only: [], offline: false, cacheDir: join(tmpdir(), "reference-elisions"), sources: ".github/scripts/reference-elision-sources.json" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${a}`);
      return v;
    };
    if (a === "--write") opts.write = true;
    else if (a === "--offline") opts.offline = true;
    else if (a === "--file") opts.files.push(next());
    else if (a === "--only") opts.only.push(Number(next()));
    else if (a === "--cache-dir") opts.cacheDir = next();
    else if (a === "--sources") opts.sources = next();
    else if (a === "--report") opts.report = next();
    else throw new Error(`Unknown argument ${a}`);
  }
  if (opts.files.length === 0) opts.files = DEFAULT_FILES;
  return opts;
}

function pdfToText(file) {
  try {
    return execFileSync("pdftotext", [file, "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  } catch {
    return execFileSync("python3", ["-c", "import sys; from pdfminer.high_level import extract_text; print(extract_text(sys.argv[1]))", file], {
      encoding: "utf8",
      maxBuffer: 1 << 28,
    });
  }
}

/** Fetches (or reads from the cache) one source and returns its text candidates. */
export async function loadSource(url, { cacheDir, offline }) {
  mkdirSync(cacheDir, { recursive: true });
  const local = url.startsWith("file:") ? resolve(root, url.slice(5)) : undefined;
  const key = createHash("md5").update(url).digest("hex").slice(0, 12);
  let file = local ?? join(cacheDir, key);
  if (!local && !existsSync(file)) {
    if (offline) throw new Error("not in the cache (--offline)");
    const res = await fetch(url, { redirect: "follow", headers: { "user-agent": USER_AGENT, accept: "text/html,application/pdf,*/*" }, signal: AbortSignal.timeout(45_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const bytes = readFileSync(file);
  if (bytes.subarray(0, 5).toString() === "%PDF-") {
    const pdf = `${file}.pdf`;
    if (!existsSync(pdf)) writeFileSync(pdf, bytes);
    return [plainToSourceText(pdfToText(pdf))];
  }
  const text = bytes.toString("utf8");
  if (/^Title: [\s\S]*?\nMarkdown Content:\n/.test(text)) return [markdownToSourceText(text)];
  if (!/<[a-z!][^>]*>/i.test(text.slice(0, 2000))) return [plainToSourceText(text)];
  return [htmlToSourceText(text), htmlToSourceText(text, { region: "all" })];
}

/** Open-access copies of a DOI's work, from OpenAlex (PDFs first). */
export async function openAccessLinks(doiUrl, { offline } = {}) {
  const doi = /^https?:\/\/(?:dx\.)?doi\.org\/(10\..+)$/i.exec(doiUrl)?.[1];
  if (!doi || offline) return [];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`https://api.openalex.org/works/doi:${doi}?select=locations,open_access`, { signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const work = await res.json();
      const places = (work.locations ?? []).filter((l) => l.is_oa);
      return [...new Set([...places.map((l) => l.pdf_url), work.open_access?.oa_url, ...places.map((l) => l.landing_page_url)].filter(Boolean))];
    } catch {
      await new Promise((done) => setTimeout(done, 1500 * (attempt + 1)));
    }
  }
  return [];
}

export async function run(argv, { log = console.log } = {}) {
  const opts = parseArgs(argv);
  const extra = existsSync(resolve(root, opts.sources)) ? JSON.parse(readFileSync(resolve(root, opts.sources), "utf8")) : {};
  const cacheDir = resolve(root, opts.cacheDir);
  const results = [];
  for (const file of opts.files) {
    const path = resolve(root, file);
    const paper = file.split("/").at(-2);
    const mdx = readFileSync(path, "utf8");
    const replacements = [];
    for (const card of parseCards(mdx)) {
      if (!hasElision(card.quote.html)) continue;
      if (opts.only.length && !opts.only.includes(card.number)) continue;
      const key = `${paper}#${card.number}`;
      const entry = { paper, number: card.number, cite: card.summary, url: card.url ?? "", sources: [], status: "unrecovered", reason: "" };
      results.push(entry);
      if (isRecovered(card.quote.html)) {
        entry.reason = "already recovered";
        continue;
      }
      if (typeof extra[key] === "string") {
        entry.reason = extra[key];
        continue;
      }
      const links = [...(card.url ? [card.url] : []), ...(extra[key] ?? [])];
      const open = (await Promise.all(links.map((url) => openAccessLinks(url, opts)))).flat();
      const urls = [...new Set([...links, ...open])].flatMap((url) => (/^https?:/.test(url) ? [url, `https://web.archive.org/web/2id_/${url}`] : [url]));
      if (urls.length === 0) {
        entry.reason = "no link in the citation (printed source)";
        continue;
      }
      const reasons = [];
      for (const url of urls) {
        try {
          for (const text of await loadSource(url, { cacheDir, offline: opts.offline })) {
            const result = recoverQuote(card.quote.html, text);
            if (result.status !== "unrecovered") {
              Object.assign(entry, { status: result.status, reason: "", notes: result.notes, gaps: result.gaps.filter((g) => typeof g === "string").map((g) => g.slice(0, 200)), sourceUrl: url });
              replacements.push([card, result.html]);
              break;
            }
            reasons.push(`${url}: ${result.reason}`);
          }
        } catch (error) {
          reasons.push(`${url}: ${error.message}`);
        }
        if (entry.status !== "unrecovered") break;
      }
      if (entry.status === "unrecovered") entry.reason = [...new Set(reasons)].join(" | ");
      entry.sources = urls;
    }
    if (opts.write && replacements.length) writeFileSync(path, applyRecoveries(mdx, replacements));
  }
  for (const r of results) log(`${{ recovered: "OK  ", partial: "PART" }[r.status] ?? "SKIP"} ${r.paper}#${r.number} ${r.cite.slice(0, 70)}${r.reason ? `\n       ${r.reason.slice(0, 300)}` : ""}`);
  const count = (status) => results.filter((r) => r.status === status).length;
  log(`${results.length} cards with [...]: ${count("recovered")} recovered, ${count("partial")} partly (paragraphs only), ${count("unrecovered")} left as they were${opts.write ? "" : " (dry run; pass --write)"}`);
  if (opts.report) writeFileSync(resolve(root, opts.report), JSON.stringify(results, null, 2));
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
