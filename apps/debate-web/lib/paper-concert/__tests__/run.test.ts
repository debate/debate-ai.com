/**
 * @fileoverview Paper concert job: seed stored URLs, scrape through a QwkSearch
 * stub, skip unchanged hashes, and publish MDX + RefDoc pages into D1.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import * as schema from "@/lib/database/schema";
import type { QwkSearchClient } from "@/lib/qwksearch/api-client";
import { resetEnsuredSynergySlayerMdxTable, getSynergySlayerMdx } from "@/lib/synergy-slayer-mdx/store";
import { checkPaperConcert, ingestPaperConcert } from "../run";
import { resetEnsuredPaperConcertTable, listPaperConcertDocs, updatePaperConcertUrl } from "../store";

const CRITIQUES_HTML = `<p>Synergy Slayer of Critique Decision-Frames in Debate</p>
<p>Abstract. Critiques are misapplied as gateways.</p>
<p>Introduction &amp; Outline Summaries</p>
<p>This paper argues that critique should not preclude the plan and that readers facing harm need a feasible alternative they could actually use in public.</p>
<p>Part I: The Standard</p>
<p>1. The Concerned Reader Standard</p>
<p>1. Reader-centered ballot: Judges should read the affirmative as an article meant to persuade a reasonable public reader of the thesis.</p>
<p>Part I. The Standard</p>
<p>1. The Concerned Reader Standard</p>
<p>Judges can evaluate debates only through the lens of a reasonable intended reader resolved to read the affirmative as an article.</p>
<p>Conclusion</p>
<p>Critics commit the Nirvana fallacy by comparing real proposals to idealized mindsets instead of feasible alternatives in the round.</p>
<p>References</p>
<p>Albert, Michael. “Looking Back, Moving Forward.” Z Magazine, September 1998. https://znetwork.org/albert</p>`;

function freshDb() {
  resetEnsuredPaperConcertTable();
  resetEnsuredSynergySlayerMdxTable();
  const client = createClient({ url: ":memory:" });
  return drizzle(client, { schema });
}

function qwk(html: string): QwkSearchClient {
  return {
    async search() {
      return [];
    },
    async article(url: string) {
      return { url, html, title: "Doc" };
    },
  };
}

describe("paper concert store + job", () => {
  beforeEach(() => {
    resetEnsuredPaperConcertTable();
    resetEnsuredSynergySlayerMdxTable();
  });

  it("seeds the two Google Doc URLs", async () => {
    const db = freshDb();
    const rows = await listPaperConcertDocs(db);
    expect(rows.map((row) => row.id).sort()).toEqual(["critical-theory", "critiques"]);
    expect(rows.find((row) => row.id === "critiques")!.url).toContain("1rM93BCKJ0PBZr60liLaSly1vlQSNgvplVS4kdQ_xpnY");
    expect(rows.find((row) => row.id === "critical-theory")!.url).toContain(
      "1WxTJi2kM9TJYlDCTnDraSyDPaE-RF2-HKEuB8-qqL1M",
    );
  });

  it("publishes MDX sections and RefDoc references after a scrape", async () => {
    const db = freshDb();
    const result = await ingestPaperConcert(db, qwk(CRITIQUES_HTML), { paperId: "critiques", force: true });
    expect(result.published).toEqual([{ id: "critiques", pages: expect.any(Number) }]);
    expect(result.published[0]!.pages).toBeGreaterThan(3);

    const section = await getSynergySlayerMdx(db, "critiques/01-concerned-reader-standard");
    expect(section?.content).toContain("reasonable intended reader");
    expect(section?.content).not.toContain("Albert, Michael");

    const refs = await getSynergySlayerMdx(db, "critiques/references");
    expect(refs?.content).toContain("<details><summary>");
    expect(refs?.content).toContain("Albert, Michael");
    expect(refs?.content).toContain("debate-card");
  });

  it("does not republish when the scraped text hash is unchanged", async () => {
    const db = freshDb();
    await ingestPaperConcert(db, qwk(CRITIQUES_HTML), { paperId: "critiques", force: true });
    const second = await ingestPaperConcert(db, qwk(CRITIQUES_HTML), { paperId: "critiques" });
    expect(second.published).toEqual([]);
    const checked = await checkPaperConcert(db, qwk(CRITIQUES_HTML), "critiques");
    expect(checked.docs.find((doc) => doc.id === "critiques")?.lastStatus).toBe("unchanged");
  });

  it("scrapes the Google Doc id from a saved URL", async () => {
    const db = freshDb();
    const nextUrl = "https://docs.google.com/document/d/1SavedReplacementDocIdAAAAAAAAAAA/edit";
    await updatePaperConcertUrl(db, "critiques", nextUrl);
    const seen: string[] = [];
    const client: QwkSearchClient = {
      async search() {
        return [];
      },
      async article(url: string) {
        seen.push(url);
        return { url, html: CRITIQUES_HTML, title: "Doc" };
      },
    };
    await checkPaperConcert(db, client, "critiques");
    expect(seen.some((url) => url.includes("1SavedReplacementDocIdAAAAAAAAAAA"))).toBe(true);
  });
});
