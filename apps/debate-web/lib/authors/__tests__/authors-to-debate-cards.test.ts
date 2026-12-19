import { describe, expect, it } from "vite-plus/test";
import type { AuthorsDataset } from "@debate-ai/help-docs/lib/authors/types";
import snapshot from "../authors-snapshot.json";
import {
  AUTHORS_REF_SOURCE_PREFIX,
  authorsCitationCardId,
  authorsDatasetToDebateCardBatches,
  authorsDatasetToDebateCards,
  authorsRefSourceFile,
  citationToDebateCard,
  shortCiteForAuthor,
} from "../authors-to-debate-cards";

const dataset = snapshot as unknown as AuthorsDataset;

describe("shortCiteForAuthor", () => {
  it("uses the family name and two-digit year", () => {
    expect(
      shortCiteForAuthor(
        {
          id: "author:michael-albert",
          slug: "michael-albert",
          name: "Michael Albert",
          sortName: "Albert, Michael",
          normalizedName: "michael albert",
          kind: "person",
          qualifications: "",
          aliases: [],
          cardCount: 1,
          quoteCount: 1,
          firstYear: 1998,
          lastYear: 1998,
        },
        1998,
        "1998",
      ),
    ).toBe("Albert 98");
  });

  it("falls back without a year", () => {
    expect(shortCiteForAuthor(undefined, null, "")).toBe("Anon");
  });
});

describe("authorsCitationCardId", () => {
  it("stays in the high caselist id band and is stable", () => {
    const id = authorsCitationCardId("journal/activism#ref-albert-1998");
    expect(id).toBeGreaterThanOrEqual(2 ** 51);
    expect(id).toBeLessThan(2 ** 52);
    expect(authorsCitationCardId("journal/activism#ref-albert-1998")).toBe(id);
    expect(authorsCitationCardId("journal/activism#ref-other")).not.toBe(id);
  });
});

describe("authorsDatasetToDebateCards", () => {
  const cards = authorsDatasetToDebateCards(dataset);

  it("maps nearly every citation into a Shared Cites row", () => {
    expect(cards.length).toBeGreaterThan(450);
    expect(cards.length).toBeLessThanOrEqual(dataset.citations.length);
  });

  it("uses authors-ref source files per collection", () => {
    const batches = authorsDatasetToDebateCardBatches(dataset);
    expect(batches.length).toBe(dataset.collections.length);
    for (const batch of batches) {
      expect(batch.sourceFile.startsWith(AUTHORS_REF_SOURCE_PREFIX)).toBe(true);
      expect(batch.cards.length).toBeGreaterThan(0);
    }
    expect(authorsRefSourceFile("journal/critiques")).toBe("authors-ref:journal/critiques");
  });

  it("keeps searchable text and an author-filterable short cite", () => {
    const albert = dataset.citations.find((citation) => citation.id === "journal/activism#ref-albert-1998");
    expect(albert).toBeTruthy();
    const author = dataset.authors.find((candidate) => candidate.id === albert!.authors[0]?.authorId);
    const card = citationToDebateCard(albert!, author);
    expect(card).toMatchObject({
      cite: "Albert 98",
      year: 1998,
      caselistDisplayName: albert!.collectionTitle,
    });
    expect(card!.tag.length).toBeGreaterThan(20);
    expect(card!.fulltext.length).toBeGreaterThan(100);
    expect(card!.fullcite).toContain("Albert");
  });

  it("skips citations with no tag or quote text", () => {
    const empty = dataset.citations.find(
      (citation) => !citation.summary.trim() && !citation.quoteText.trim() && !citation.quoteHtml.trim() && !citation.title.trim(),
    );
    if (!empty) {
      // Snapshot may not have a fully empty row; still assert the mapper's rule.
      expect(
        citationToDebateCard(
          {
            ...dataset.citations[0]!,
            summary: "",
            title: "",
            quoteText: "",
            quoteHtml: "",
          },
          undefined,
        ),
      ).toBeNull();
      return;
    }
    expect(citationToDebateCard(empty, undefined)).toBeNull();
  });
});
