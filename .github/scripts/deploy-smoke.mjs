#!/usr/bin/env node
/**
 * Five essential Puppeteer smoke checks for the Cloudflare deploy gate.
 *
 * Targets the Worker under SMOKE_BASE_URL (default http://127.0.0.1:8787).
 * Any failure exits non-zero with a clear ::error:: line so the workflow
 * stops before migrations or `wrangler deploy`.
 *
 * 1. Homepage loads / renders
 * 2. Key APIs return data
 * 3. Database / data path works (videos API that hits D1, with JSON fallback)
 * 4. Videos page loads and is scrollable
 * 5. Developer docs load
 */
import puppeteer from "puppeteer";

const BASE = (process.env.SMOKE_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const REQUIRE_SQL = process.env.SMOKE_REQUIRE_SQL === "true";
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 45_000);

/** Chromium's Googlebot UA — Turnstile lets named crawlers through. */
const CRAWLER_UA =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const failures = [];

function fail(name, detail) {
  const message = `${name}: ${detail}`;
  failures.push(message);
  console.error(`::error::Smoke test failed — ${message}`);
}

function ok(name, detail) {
  console.log(`✓ ${name}: ${detail}`);
}

async function withPage(browser, fn) {
  const page = await browser.newPage();
  await page.setUserAgent(CRAWLER_UA);
  page.setDefaultTimeout(TIMEOUT_MS);
  try {
    return await fn(page);
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** Fetch JSON via the page's origin so cookies / relative URLs match. */
async function fetchJson(page, path) {
  return page.evaluate(async (url) => {
    const res = await fetch(url, { credentials: "omit" });
    const text = await res.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: res.status, body };
  }, `${BASE}${path}`);
}

async function testHomepage(browser) {
  const name = "1. Homepage loads";
  await withPage(browser, async (page) => {
    const response = await page.goto(`${BASE}/`, {
      waitUntil: "domcontentloaded",
    });
    const status = response?.status() ?? 0;
    if (status < 200 || status >= 400) {
      fail(name, `HTTP ${status} for ${BASE}/`);
      return;
    }
    await page.waitForSelector("body", { timeout: TIMEOUT_MS });
    const { title, textLength, hasRoot } = await page.evaluate(() => {
      const body = document.body;
      return {
        title: document.title || "",
        textLength: (body?.innerText || "").trim().length,
        hasRoot: Boolean(body && body.children.length > 0),
      };
    });
    if (!hasRoot || textLength < 20) {
      fail(name, `page rendered almost empty (title="${title}", textLength=${textLength})`);
      return;
    }
    ok(name, `HTTP ${status}, title="${title}", ~${textLength} chars`);
  });
}

async function testKeyApis(browser) {
  const name = "2. Key APIs return data";
  await withPage(browser, async (page) => {
    // Land on origin first so relative fetch works cleanly.
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });

    const videos = await fetchJson(page, "/api/videos?limit=3");
    if (videos.status !== 200) {
      fail(name, `/api/videos returned HTTP ${videos.status}`);
      return;
    }
    if (!videos.body || !Array.isArray(videos.body.videos)) {
      fail(name, `/api/videos body missing videos[]: ${JSON.stringify(videos.body)?.slice(0, 200)}`);
      return;
    }

    const meta = await fetchJson(page, "/api/videos/meta");
    if (meta.status !== 200) {
      fail(name, `/api/videos/meta returned HTTP ${meta.status}`);
      return;
    }
    const counts = meta.body?.counts;
    if (!counts || typeof counts.total !== "number") {
      fail(name, `/api/videos/meta missing counts.total: ${JSON.stringify(meta.body)?.slice(0, 200)}`);
      return;
    }

    ok(
      name,
      `/api/videos → ${videos.body.videos.length} rows (backend=${videos.body.backend}); /api/videos/meta counts.total=${counts.total}`,
    );
  });
}

async function testDatabasePath(browser) {
  const name = "3. Database / data path";
  await withPage(browser, async (page) => {
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    const { status, body } = await fetchJson(page, "/api/videos?limit=5");
    if (status !== 200) {
      fail(name, `/api/videos returned HTTP ${status}`);
      return;
    }
    if (!body || body.error) {
      fail(name, `/api/videos error: ${JSON.stringify(body)}`);
      return;
    }
    const videos = Array.isArray(body.videos) ? body.videos : [];
    const total = typeof body.total === "number" ? body.total : videos.length;
    const backend = body.backend;

    if (REQUIRE_SQL && backend !== "sql") {
      fail(name, `expected D1/sql backend, got backend=${backend} (SMOKE_REQUIRE_SQL=true)`);
      return;
    }
    if (total < 1 && videos.length < 1) {
      fail(name, `no video rows returned (backend=${backend}, total=${total})`);
      return;
    }
    ok(name, `backend=${backend}, total=${total}, pageRows=${videos.length}`);
  });
}

async function testVideosPage(browser) {
  const name = "4. Videos page loads";
  await withPage(browser, async (page) => {
    const response = await page.goto(`${BASE}/videos`, {
      waitUntil: "domcontentloaded",
    });
    const status = response?.status() ?? 0;
    if (status < 200 || status >= 400) {
      fail(name, `HTTP ${status} for ${BASE}/videos`);
      return;
    }
    await page.waitForSelector("body", { timeout: TIMEOUT_MS });
    // Give the client grid a moment to paint before measuring scroll.
    await new Promise((r) => setTimeout(r, 1500));

    const metrics = await page.evaluate(() => {
      const scrollingElement = document.scrollingElement || document.documentElement;
      const body = document.body;
      const text = (body?.innerText || "").trim();
      return {
        textLength: text.length,
        scrollHeight: scrollingElement?.scrollHeight ?? 0,
        clientHeight: scrollingElement?.clientHeight ?? 0,
        overflowY: body ? getComputedStyle(body).overflowY : "",
      };
    });

    if (metrics.textLength < 20) {
      fail(name, `videos page nearly empty (textLength=${metrics.textLength})`);
      return;
    }

    const scrollable =
      metrics.scrollHeight > metrics.clientHeight + 8 ||
      metrics.overflowY === "auto" ||
      metrics.overflowY === "scroll" ||
      metrics.scrollHeight > 600;

    if (!scrollable) {
      fail(
        name,
        `page does not look scrollable (scrollHeight=${metrics.scrollHeight}, clientHeight=${metrics.clientHeight})`,
      );
      return;
    }

    ok(
      name,
      `HTTP ${status}, scrollHeight=${metrics.scrollHeight}, clientHeight=${metrics.clientHeight}`,
    );
  });
}

async function testDeveloperDocs(browser) {
  const name = "5. Developer docs load";
  await withPage(browser, async (page) => {
    const response = await page.goto(`${BASE}/docs/dev`, {
      waitUntil: "domcontentloaded",
    });
    const status = response?.status() ?? 0;
    if (status < 200 || status >= 400) {
      fail(name, `HTTP ${status} for ${BASE}/docs/dev`);
      return;
    }
    await page.waitForSelector("body", { timeout: TIMEOUT_MS });
    const { title, hasHeading, textSnippet } = await page.evaluate(() => {
      const heading = document.querySelector("h1");
      const text = (document.body?.innerText || "").trim();
      return {
        title: document.title || "",
        hasHeading: Boolean(heading && /developer/i.test(heading.textContent || "")),
        textSnippet: text.slice(0, 120),
      };
    });
    const looksLikeDocs =
      hasHeading ||
      /developer\s+docs/i.test(title) ||
      /developer\s+docs/i.test(textSnippet);

    if (!looksLikeDocs) {
      fail(
        name,
        `expected developer docs content, got title="${title}" snippet="${textSnippet.replace(/\s+/g, " ")}"`,
      );
      return;
    }
    ok(name, `HTTP ${status}, title="${title}"`);
  });
}

async function main() {
  console.log(`Deploy smoke gate → ${BASE} (REQUIRE_SQL=${REQUIRE_SQL})`);
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    await testHomepage(browser);
    await testKeyApis(browser);
    await testDatabasePath(browser);
    await testVideosPage(browser);
    await testDeveloperDocs(browser);
  } finally {
    await browser.close().catch(() => undefined);
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} of 5 smoke test(s) failed. Deploy is blocked.`);
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }

  console.log("\nAll 5 deploy smoke tests passed.");
}

main().catch((error) => {
  console.error(`::error::Smoke gate crashed: ${error?.stack || error}`);
  process.exit(1);
});
