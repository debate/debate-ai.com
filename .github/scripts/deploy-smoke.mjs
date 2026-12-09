#!/usr/bin/env node
/**
 * Top five critical Puppeteer checks for the Cloudflare Build / deploy gate.
 *
 * These are the only tests the Build workflow runs. The full Vitest suite is
 * not part of Build (it lives in the separate Tests workflow).
 *
 * Targets the Worker under SMOKE_BASE_URL (default http://127.0.0.1:8787).
 * Any failure exits non-zero with a clear ::error:: line so the workflow
 * stops before migrations or `wrangler deploy`.
 *
 *  1. Homepage loads / renders
 *  2. Key APIs return data (/api/videos, /api/videos/meta)
 *  3. Database / data path (videos list; sql when remote D1 is up)
 *  4. Videos page loads and is scrollable (AppShell / nested panes)
 *  5. Developer docs load
 *
 * Puppeteer is installed into $SMOKE_DIR by run-deploy-smoke.sh. ESM ignores
 * NODE_PATH, so the shell copies this file into that directory and runs it
 * there. loadPuppeteer() still resolves from SMOKE_DIR explicitly so a
 * mistaken cwd cannot produce ERR_MODULE_NOT_FOUND again.
 */
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SMOKE_DIR = process.env.SMOKE_DIR || HERE;

async function loadPuppeteer() {
  const roots = [...new Set([SMOKE_DIR, HERE].filter(Boolean))];
  const errors = [];

  for (const root of roots) {
    const pkgJson = path.join(root, "package.json");
    const nodeModules = path.join(root, "node_modules", "puppeteer");
    if (!existsSync(nodeModules)) {
      errors.push(`${nodeModules} (missing)`);
      continue;
    }
    try {
      // createRequire follows the package.json "exports" the same way a CJS
      // require from that install root would — reliable even when this file
      // was started via an unexpected working directory.
      const require = createRequire(
        existsSync(pkgJson) ? pkgJson : path.join(nodeModules, "package.json"),
      );
      return require("puppeteer");
    } catch (err) {
      errors.push(`${nodeModules}: ${err?.message || err}`);
    }
    try {
      // ESM fallback via file URL into the install tree.
      const esmEntry = path.join(nodeModules, "lib", "esm", "puppeteer", "puppeteer.js");
      if (existsSync(esmEntry)) {
        const mod = await import(pathToFileURL(esmEntry).href);
        return mod.default ?? mod;
      }
    } catch (err) {
      errors.push(`esm ${nodeModules}: ${err?.message || err}`);
    }
  }

  // Last resort: normal package resolution from this file's directory.
  try {
    const mod = await import("puppeteer");
    return mod.default ?? mod;
  } catch (err) {
    errors.push(`import("puppeteer"): ${err?.message || err}`);
  }

  throw new Error(
    `Cannot load puppeteer from SMOKE_DIR=${SMOKE_DIR}. Tried:\n- ${errors.join("\n- ")}`,
  );
}

const BASE = (process.env.SMOKE_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const REQUIRE_SQL = process.env.SMOKE_REQUIRE_SQL === "true";
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 45_000);
const CRITICAL_COUNT = 5;

/** Chromium's Googlebot UA — Turnstile lets named crawlers through. */
const CRAWLER_UA =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const failures = [];

function fail(name, detail) {
  const message = `${name}: ${detail}`;
  failures.push(message);
  console.error(`::error::Critical test failed — ${message}`);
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

/** Shared page-load assertion: HTTP OK + non-empty body text. */
async function assertPageLoads(browser, name, path, { minText = 20 } = {}) {
  await withPage(browser, async (page) => {
    const response = await page.goto(`${BASE}${path}`, {
      waitUntil: "domcontentloaded",
    });
    const status = response?.status() ?? 0;
    if (status < 200 || status >= 400) {
      fail(name, `HTTP ${status} for ${BASE}${path}`);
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
    if (!hasRoot || textLength < minText) {
      fail(name, `page rendered almost empty (title="${title}", textLength=${textLength})`);
      return;
    }
    ok(name, `HTTP ${status}, title="${title}", ~${textLength} chars`);
  });
}

async function testHomepage(browser) {
  await assertPageLoads(browser, "1. Homepage loads", "/");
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
    // Local smoke uses the JSON fixture fallback (no remote D1). That path
    // must still return rows — an empty `videos[]` with HTTP 200 used to let
    // this check pass while critical test 3 failed on total=0.
    if (videos.body.videos.length < 1) {
      fail(
        name,
        `/api/videos returned 0 rows (backend=${videos.body.backend}, total=${videos.body.total ?? "?"})`,
      );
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
    if (counts.total < 1) {
      fail(name, `/api/videos/meta counts.total=${counts.total} (backend=${meta.body?.backend})`);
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
    // AppShell mounts `[data-app-scroller]` (`h-screen` + `overflow-y: auto`).
    // The document itself stays viewport-tall by design — sticky chrome and
    // dock clearance scroll inside that pane, not on `document.scrollingElement`.
    await page.waitForSelector("[data-app-scroller]", { timeout: TIMEOUT_MS }).catch(() => undefined);

    // When remote D1 is up, wait for the client feed to leave "Loading…" and
    // for the app scroller to grow past the viewport (video rows). Local JSON
    // fallback can be empty; there we only require shell chrome to be scrollable.
    if (REQUIRE_SQL) {
      await page
        .waitForFunction(
          () => {
            const app = document.querySelector("[data-app-scroller]");
            if (!app) return false;
            const text = (document.body?.innerText || "").trim();
            if (/Loading videos/i.test(text)) return false;
            return app.scrollHeight > app.clientHeight + 8;
          },
          { timeout: TIMEOUT_MS },
        )
        .catch(() => undefined);
    } else {
      await new Promise((r) => setTimeout(r, 2000));
    }

    const metrics = await page.evaluate(() => {
      const scrollingElement = document.scrollingElement || document.documentElement;
      const body = document.body;
      const text = (body?.innerText || "").trim();
      const app = document.querySelector("[data-app-scroller]");

      // Nested panes (AppShell scroller, ResizableSidebarLayout columns) own
      // vertical scroll. Document.scrollingElement is usually locked to the
      // viewport (`h-screen`), so measuring only that false-fails a healthy
      // /videos page (master CI: scrollHeight=600, clientHeight=600).
      const nestedScrollers = [];
      for (const el of document.querySelectorAll("*")) {
        const cs = getComputedStyle(el);
        if (cs.overflowY !== "auto" && cs.overflowY !== "scroll") continue;
        if (el.scrollHeight <= el.clientHeight + 8) continue;
        nestedScrollers.push({
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          isAppScroller: el === app,
        });
        if (nestedScrollers.length >= 8) break;
      }

      return {
        textLength: text.length,
        hasAppScroller: Boolean(app),
        scrollHeight: scrollingElement?.scrollHeight ?? 0,
        clientHeight: scrollingElement?.clientHeight ?? 0,
        appScrollHeight: app?.scrollHeight ?? 0,
        appClientHeight: app?.clientHeight ?? 0,
        nestedScrollers,
        videoNavLinks: document.querySelectorAll('a[href*="/videos"]').length,
        stillLoading: /Loading videos/i.test(text),
      };
    });

    if (metrics.textLength < 20) {
      fail(name, `videos page nearly empty (textLength=${metrics.textLength})`);
      return;
    }

    if (!metrics.hasAppScroller) {
      fail(name, "videos page missing AppShell [data-app-scroller]");
      return;
    }

    // Require an actual taller-than-viewport pane. Do not treat `overflow: auto`
    // alone as success — AppShell always sets that on `[data-app-scroller]`.
    const documentScrollable = metrics.scrollHeight > metrics.clientHeight + 8;
    const appScrollable = metrics.appScrollHeight > metrics.appClientHeight + 8;
    const nestedScrollable = metrics.nestedScrollers.length > 0;

    // With D1/sql, guests must get a tall video grid (app scroller grows).
    // Sidebar-only scroll is not enough when the library has thousands of rows.
    if (REQUIRE_SQL && !documentScrollable && !appScrollable) {
      fail(
        name,
        `videos grid did not grow app scroller with sql data (doc=${metrics.scrollHeight}/${metrics.clientHeight}, app=${metrics.appScrollHeight}/${metrics.appClientHeight}, loading=${metrics.stillLoading}, text~${metrics.textLength})`,
      );
      return;
    }

    if (!documentScrollable && !appScrollable && !nestedScrollable) {
      fail(
        name,
        `page does not look scrollable (doc=${metrics.scrollHeight}/${metrics.clientHeight}, app=${metrics.appScrollHeight}/${metrics.appClientHeight}, nested=0, videoNavLinks=${metrics.videoNavLinks})`,
      );
      return;
    }

    const via = documentScrollable ? "document" : appScrollable ? "app-scroller" : "nested";
    ok(
      name,
      `HTTP ${status}, via=${via}, text~${metrics.textLength}, app=${metrics.appScrollHeight}/${metrics.appClientHeight}, nested=${metrics.nestedScrollers.length}`,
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
  console.log(`Critical deploy gate (${CRITICAL_COUNT}) → ${BASE} (REQUIRE_SQL=${REQUIRE_SQL})`);
  const puppeteerModule = await loadPuppeteer();
  const puppeteer = puppeteerModule?.default ?? puppeteerModule;
  if (!puppeteer?.launch) {
    throw new Error(`puppeteer.launch missing after load from SMOKE_DIR=${SMOKE_DIR}`);
  }

  const launchOpts = {
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  };
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    launchOpts.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
    console.log(`Using PUPPETEER_EXECUTABLE_PATH=${launchOpts.executablePath}`);
  }

  const browser = await puppeteer.launch(launchOpts);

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
    console.error(`\n${failures.length} of ${CRITICAL_COUNT} critical test(s) failed. Deploy is blocked.`);
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }

  console.log(`\nAll ${CRITICAL_COUNT} critical deploy tests passed.`);
}

main().catch((error) => {
  console.error(`::error::Critical deploy gate crashed: ${error?.stack || error}`);
  process.exit(1);
});
