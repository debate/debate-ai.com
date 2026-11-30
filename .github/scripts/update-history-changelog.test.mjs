import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseModelJson, run } from "./update-history-changelog.mjs";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "history-changelog");
const LOG = join(fixtures, "git-log.tsv");
const HEAD = "dddd0004".padEnd(40, "0");
const quiet = { log: () => {} };

let server;
let requests;
let reply;
let dir;
let file;

before(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      requests.push({ headers: req.headers, body: JSON.parse(body) });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: reply(requests.at(-1)) } }] }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${server.address().port}/api/v1`;
  process.env.OPENROUTER_API_KEY = "test-key-not-real";
  delete process.env.GITHUB_OUTPUT;
});
after(() => server.close());

beforeEach(() => {
  requests = [];
  reply = ({ body }) => {
    const month = /^Month: (\w+ \d{4})/m.exec(body.messages[1].content)[1];
    return JSON.stringify({
      intro: `**Mock summary for ${month}**.`,
      bullets: ["- Rankings: **region filter** on team rankings.", "Settings: **export saved rounds**."],
    });
  };
  dir = mkdtempSync(join(tmpdir(), "history-changelog-"));
  file = join(dir, "history.mdx");
  copyFileSync(join(fixtures, "history.mdx"), file);
});

const opts = (extra = {}) => ({ file, gitLogFile: LOG, headSha: HEAD, now: "2026-12-02T12:00:00Z", ...extra });

test("without a marker, rebuilds from the latest page month with git-owned counts", async () => {
  const result = await run(opts(), quiet);
  assert.equal(result.changed, true);
  const out = readFileSync(file, "utf8");

  assert.match(out, new RegExp(`\\{/\\* changelog-sync: ${HEAD} \\*/\\}`));
  assert.match(out, /^## December 2026 \(so far\) — 1 commits$/m);
  assert.match(out, /^## November 2026 — 4 commits$/m);
  assert.match(out, /^## October 2026 — 3 commits$/m);
  assert.ok(out.indexOf("## December 2026") < out.indexOf("## November 2026"));
  assert.ok(out.indexOf("## November 2026") < out.indexOf("## October 2026"));
  assert.match(out, /^\*\*Mock summary for November 2026\*\*\.$/m);
  assert.match(out, /^- Rankings: \*\*region filter\*\* on team rankings\.$/m);
  assert.match(out, /^Nov 2026 +4 +/m);
  assert.match(out, /^Dec 2026 +1 +/m);
  assert.ok(out.indexOf("Nov 2026") < out.indexOf("Dec 2026"));
  assert.ok(out.includes("## December 2025 — 6 commits"));
  assert.ok(out.includes("Jul 2016     ~240  ████▊"));
  // October had no new commits, so its prose is untouched.
  assert.ok(out.includes("- **Launched play-money prediction markets** on debates and tournaments."));
  assert.ok(!out.includes("Mock summary for October"));
});

test("sends only prose work to the model: no merge or bot commits, counts not requested", async () => {
  await run(opts(), quiet);
  assert.equal(requests.length, 2);
  const [nov, dec] = requests;
  assert.equal(nov.headers.authorization, "Bearer test-key-not-real");
  const novPrompt = nov.body.messages[1].content;
  assert.match(novPrompt, /school page legend/);
  assert.match(novPrompt, /keep dock docked/);
  assert.ok(!novPrompt.includes("auto-update changelog"));
  assert.match(nov.body.messages[0].content, /NEVER write commit counts/);
  assert.match(dec.body.messages[1].content, /chapter markers/);
});

test("with a marker, only newer commits are summarized and other months are untouched", async () => {
  const withMarker = readFileSync(file, "utf8").replace(
    "# Changelog\n",
    `# Changelog\n{/* changelog-sync: ${"bbbb0002".padEnd(40, "0")} */}\n`,
  );
  writeFileSync(file, withMarker);
  await run(opts(), quiet);
  const nov = requests[0].body.messages[1].content;
  assert.match(nov, /region filter/);
  assert.ok(!nov.includes("export saved rounds"));
  assert.ok(!nov.includes("school page legend"));
});

test("is a no-op when the marker already points at HEAD", async () => {
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace("# Changelog\n", `# Changelog\n{/* changelog-sync: ${HEAD} */}\n`),
  );
  const before = readFileSync(file, "utf8");
  const result = await run(opts({ now: "2026-11-30T12:00:00Z" }), quiet);
  assert.equal(result.changed, false);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal(requests.length, 0);
});

test("a second run right after the first changes nothing", async () => {
  await run(opts(), quiet);
  const afterFirst = readFileSync(file, "utf8");
  requests = [];
  const second = await run(opts(), quiet);
  assert.equal(second.changed, false);
  assert.equal(readFileSync(file, "utf8"), afterFirst);
  assert.equal(requests.length, 0);
});

test("--dry-run writes nothing and works without an API key", async () => {
  const original = readFileSync(file, "utf8");
  const logs = [];
  const result = await run(opts({ dryRun: true }), { log: (m) => logs.push(m) });
  assert.equal(readFileSync(file, "utf8"), original);
  assert.equal(result.changed, true);
  assert.ok(logs.join("\n").includes("--dry-run: not writing"));

  const key = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  try {
    requests = [];
    const noKey = await run(opts({ dryRun: true }), quiet);
    assert.equal(requests.length, 0);
    assert.equal(readFileSync(file, "utf8"), original);
    assert.equal(typeof noKey.changed, "boolean");
    await assert.rejects(run(opts(), quiet), /OPENROUTER_API_KEY is not set/);
  } finally {
    process.env.OPENROUTER_API_KEY = key;
  }
});

test("batches large months across several model calls", async () => {
  await run(opts({ batchSize: 1 }), quiet);
  assert.equal(requests.length, 5);
  assert.match(requests[1].body.messages[1].content, /Mock summary for November 2026/);
});

test("rejects model prose that invents commit counts", () => {
  assert.throws(
    () => parseModelJson(JSON.stringify({ intro: "A big month with 1,200 commits.", bullets: ["x"] })),
    /commit count/,
  );
  assert.deepEqual(parseModelJson('```json\n{"intro":"**Hi**.","bullets":["- a","b"]}\n```'), {
    intro: "**Hi**.",
    bullets: ["a", "b"],
  });
});

test("a failing model leaves the page untouched", async () => {
  reply = () => "not json";
  const original = readFileSync(file, "utf8");
  await assert.rejects(run(opts(), quiet));
  assert.equal(readFileSync(file, "utf8"), original);
});
