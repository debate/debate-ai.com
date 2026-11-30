import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import {
  applyRecoveries,
  ELIDED_CLASS,
  escapeMdxText,
  hasElision,
  htmlToSourceText,
  isRecovered,
  locateSegments,
  markdownToSourceText,
  MAX_PARAGRAPH_SIDE,
  paragraphAt,
  parseCards,
  quoteSegments,
  rebuildQuote,
  recoverQuote,
} from "./reference-elisions.mjs";
import { parseArgs, run } from "./recover-reference-elisions.mjs";

const QUOTE = "<p><u><mark>The first sentence. [...] The last sentence ends here.</mark></u></p>";
const SOURCE = "Intro text.\n\nThe first sentence. This is the part that was cut out. The last sentence ends here. And a tail.\n\nNext paragraph.";
const CARD = (quote) =>
  `1. <details><summary>Smith 20 <a href="https://x.org/a">link</a></summary><div className="debate-card"><p>desc</p><hr />${quote}</div></details>`;
const MDX = `Header\n\n${CARD(QUOTE)}\n2. Plain entry, no quote.\n`;

test("finds [...] and […] markers, and ignores plain entries", () => {
  assert.equal(hasElision(QUOTE), true);
  assert.equal(hasElision("<p>Alpha […] beta</p>"), true);
  assert.equal(hasElision("<p>Alpha ... beta</p>"), false);
  assert.equal(hasElision("<p>No gaps here.</p>"), false);
});

test("splits a quote into the pieces between its markers", () => {
  assert.deepEqual(quoteSegments(QUOTE), ["The first sentence. ", " The last sentence ends here."]);
  assert.equal(quoteSegments("<p>One [...] two […] three</p>").length, 3);
});

test("parses the numbered cards of a references page", () => {
  const cards = parseCards(MDX);
  assert.equal(cards.length, 1);
  const [card] = cards;
  assert.equal(card.number, 1);
  assert.equal(card.url, "https://x.org/a");
  assert.equal(card.summary, "Smith 20 link");
  assert.equal(card.quote.html, QUOTE);
  assert.equal(MDX.split("\n")[card.index].slice(card.quote.start, card.quote.end), QUOTE);
});

test("escapes characters that MDX or markdown would read as syntax", () => {
  assert.equal(escapeMdxText("a & b <c> {d} *e* _f_ `g`"), "a &#38; b &#60;c&#62; &#123;d&#125; &#42;e&#42; &#95;f&#95; &#96;g&#96;");
});

test("finds the pieces in order, tolerating case and punctuation", () => {
  const found = locateSegments("Alpha, BETA gamma. Delta epsilon.", ["alpha beta", "delta epsilon"]);
  assert.equal(found.ok, true);
  assert.equal(found.spans.length, 2);
  assert.ok(found.spans[0].end <= found.spans[1].start);
  assert.equal(locateSegments("Delta epsilon. Alpha beta.", ["alpha beta", "delta epsilon"]).ok, false);
});

test("recovers the text under a marker, between the quoted pieces", () => {
  const result = recoverQuote(QUOTE, SOURCE);
  assert.equal(result.status, "recovered");
  assert.deepEqual(result.gaps, ["This is the part that was cut out."]);
  assert.match(result.html, new RegExp(`<mark className="${ELIDED_CLASS}" title="[^"]+">This is the part that was cut out\\.</mark>`));
  assert.ok(isRecovered(result.html));
  assert.ok(!hasElision(result.html));
});

test("keeps quoted text outside the recovered mark, underlined as before", () => {
  const { html } = recoverQuote(QUOTE, SOURCE);
  assert.ok(html.startsWith("<p><u><mark>The first sentence. </mark></u><mark"));
  assert.ok(html.includes("</mark><u><mark> The last sentence ends here.</mark></u>"));
});

test("adds the rest of the source paragraph, and nothing from other paragraphs", () => {
  const { html } = recoverQuote(QUOTE, SOURCE);
  assert.ok(html.endsWith(" And a tail.</p>"));
  assert.ok(!html.includes("Intro text"));
  assert.ok(!html.includes("Next paragraph"));
});

test("escapes recovered text so it cannot break the MDX", () => {
  const source = "The first sentence. A <b> & {x} *y* inside. The last sentence ends here.";
  const { html } = recoverQuote(QUOTE, source);
  assert.ok(html.includes("A &#60;b&#62; &#38; &#123;x&#125; &#42;y&#42; inside."));
  assert.ok(!/<b>|\{x\}/.test(html));
});

test("does not repeat punctuation the quoted piece already ended with", () => {
  const quote = "<p>He said “go home. [...] Then he left.</p>";
  const { gaps } = recoverQuote(quote, "He said “go home. Right now, and stay there. Then he left.");
  assert.equal(gaps[0], "Right now, and stay there.");
});

test("leaves a card alone when a piece is not in the source", () => {
  const result = recoverQuote(QUOTE, "Nothing here at all.");
  assert.equal(result.status, "unrecovered");
  assert.match(result.reason, /not found/);
});

test("leaves a card alone when nothing sits between the pieces", () => {
  const result = recoverQuote(QUOTE, "The first sentence. The last sentence ends here.");
  assert.equal(result.status, "unrecovered");
});

test("leaves a card alone when the pieces are far apart in the source", () => {
  const far = `The first sentence. ${"Filler words go here. ".repeat(600)}The last sentence ends here.`;
  assert.equal(recoverQuote(QUOTE, far).status, "unrecovered");
});

test("is idempotent: a recovered card is not recovered again", () => {
  const { html } = recoverQuote(QUOTE, SOURCE);
  assert.deepEqual(recoverQuote(html, SOURCE), { status: "unrecovered", reason: "already recovered" });
});

test("rebuilds a quote with several markers, one gap per marker", () => {
  const html = rebuildQuote("<p><u>One [...] two [...] three</u></p>", ["a", "b"]);
  assert.equal(html.match(new RegExp(`className="${ELIDED_CLASS}"`, "g")).length, 2);
  assert.ok(html.includes(">a</mark>") && html.includes(">b</mark>"));
});

test("keeps the […] marker when a gap could not be recovered", () => {
  const html = rebuildQuote("<p><u>One [...] two [...] three</u></p>", [undefined, "b"]);
  assert.ok(html.includes("[…]"));
  assert.equal(html.match(new RegExp(`className="${ELIDED_CLASS}"`, "g")).length, 1);
});

test("never closes the card paragraph around a recovered mark", () => {
  const html = rebuildQuote("<p><u><mark>One [...] two</mark></u></p>", ["gap"]);
  assert.equal(html.match(/<p>/g).length, 1);
  assert.equal(html.match(/<\/p>/g).length, 1);
});

test("caps how much is added when the source has no paragraph breaks", () => {
  const sentence = "A plain sentence of some length. ";
  const text = sentence.repeat(300);
  const pos = Math.floor(text.length / 2);
  const { start, end } = paragraphAt(text, pos);
  assert.ok(pos - start <= MAX_PARAGRAPH_SIDE + sentence.length);
  assert.ok(end - pos <= MAX_PARAGRAPH_SIDE + sentence.length);
});

test("applies recoveries to the card's own line only", () => {
  const [card] = parseCards(MDX);
  const { html } = recoverQuote(QUOTE, SOURCE);
  const out = applyRecoveries(MDX, [[card, html]]);
  const before = MDX.split("\n");
  const after = out.split("\n");
  assert.equal(after.length, before.length);
  assert.deepEqual(
    after.flatMap((line, i) => (line === before[i] ? [] : [i])),
    [card.index],
  );
  assert.ok(after[card.index].startsWith("1. <details><summary>Smith 20"));
  assert.ok(after[card.index].includes(`className="${ELIDED_CLASS}"`));
});

test("reads the article text out of a page, without the page furniture", () => {
  const html = "<html><body><nav>Menu</nav><article><p>One.</p><p>Two &amp; three.</p></article><footer>Footer</footer></body></html>";
  const text = htmlToSourceText(html);
  assert.match(text, /One\.\n\nTwo & three\./);
  assert.ok(!/Menu|Footer/.test(text));
});

test("reads markdown from a reader proxy as plain paragraphs", () => {
  const text = markdownToSourceText("Title: X\n\nMarkdown Content:\nSome **bold** and [a link](https://x.org) here.\n\nNext paragraph.");
  assert.equal(text, "Some bold and a link here.\n\nNext paragraph.");
});

test("parses command line options", () => {
  const opts = parseArgs(["--write", "--only", "3", "--only", "7", "--offline", "--report", "r.json"]);
  assert.equal(opts.write, true);
  assert.equal(opts.offline, true);
  assert.deepEqual(opts.only, [3, 7]);
  assert.equal(opts.report, "r.json");
  assert.throws(() => parseArgs(["--nope"]));
});

test("dry run reports a card and writes nothing; --write rewrites only its quote", async () => {
  const dir = mkdtempSync(join(tmpdir(), "elisions-"));
  const page = join(dir, "references.mdx");
  const article = join(dir, "article.html");
  const sources = join(dir, "sources.json");
  const mdx = `# Refs\n\n${CARD(QUOTE)}\n`;
  writeFileSync(page, mdx);
  writeFileSync(article, `<html><body><article><p>${SOURCE.split("\n\n")[1]}</p></article></body></html>`);
  writeFileSync(sources, JSON.stringify({ [`${basename(dir)}#1`]: [`file:${article}`] }));

  const args = ["--file", page, "--cache-dir", join(dir, "cache"), "--sources", sources, "--offline"];
  const quiet = { log: () => {} };
  const dry = await run(args, quiet);
  assert.equal(readFileSync(page, "utf8"), mdx);
  assert.equal(dry.length, 1);
  assert.equal(dry[0].status, "recovered");

  await run([...args, "--write"], quiet);
  const written = readFileSync(page, "utf8");
  assert.ok(written.includes(`className="${ELIDED_CLASS}"`));
  assert.ok(written.startsWith("# Refs\n\n1. <details>"));
  assert.deepEqual(await run(args, quiet), []);
});
