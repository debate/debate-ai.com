import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_DUPLICATE_COSINE_THRESHOLD,
  bucketNearDuplicateCards,
  buildCardTextVector,
  cardDuplicateBlockKey,
  cardTextCosineSimilarity,
  mergeDuplicateBucketPage,
  normalizeCardBodyText,
  type DuplicateBucketCard,
} from "../src/lib/card-duplicate-buckets";

const BODY =
  "Nuclear deterrence remains stable because rival arsenals guarantee retaliation and modernization programs reinforce that guarantee rather than undermining strategic balance between adversaries during regional crises.";

function card(partial: Partial<DuplicateBucketCard> & Pick<DuplicateBucketCard, "id">): DuplicateBucketCard {
  return {
    fulltext: BODY,
    duplicateCount: 7,
    bucketId: 0,
    ...partial,
  };
}

describe("normalizeCardBodyText", () => {
  it("lowercases and collapses whitespace", () => {
    expect(normalizeCardBodyText("  Hello\nWorld  ")).toBe("hello world");
  });
});

describe("cardTextCosineSimilarity", () => {
  it("scores identical bodies at 1", () => {
    const vector = buildCardTextVector(BODY);
    expect(cardTextCosineSimilarity(vector, vector)).toBeCloseTo(1);
  });

  it("scores unrelated bodies near 0", () => {
    const a = buildCardTextVector(BODY);
    const b = buildCardTextVector("Cats chase yarn across wooden floors every afternoon after lunch.");
    expect(cardTextCosineSimilarity(a, b)).toBeLessThan(0.2);
  });

  it("scores a lightly edited body above the default threshold", () => {
    const a = buildCardTextVector(BODY);
    const b = buildCardTextVector(BODY.replace("regional crises", "regional crisis windows"));
    expect(cardTextCosineSimilarity(a, b)).toBeGreaterThan(DEFAULT_DUPLICATE_COSINE_THRESHOLD);
  });
});

describe("cardDuplicateBlockKey", () => {
  it("puts highlighting-irrelevant copies of the same body in one block", () => {
    expect(cardDuplicateBlockKey(BODY)).toBe(cardDuplicateBlockKey(`  ${BODY}  `));
  });
});

describe("bucketNearDuplicateCards", () => {
  it("buckets near-identical bodies and leaves read counts untouched", () => {
    const cards = [
      card({ id: 10, duplicateCount: 12, fulltext: BODY }),
      card({
        id: 20,
        duplicateCount: 3,
        // Same cut, different "summary" wording only appears outside fulltext.
        fulltext: BODY.replace("regional crises", "regional crisis windows"),
      }),
      card({
        id: 30,
        duplicateCount: 99,
        fulltext: "Completely different evidence about trade tariffs and agriculture subsidies.",
      }),
    ];

    const result = bucketNearDuplicateCards(cards);

    expect(result.bucketsFormed).toBe(1);
    const byId = new Map(result.assignments.map((row) => [row.id, row]));
    expect(byId.get(10)?.bucketId).toBe(10);
    expect(byId.get(20)?.bucketId).toBe(10);
    expect(byId.get(30)?.bucketId).toBe(0);
    expect(byId.get(10)?.duplicateCount).toBe(12);
    expect(byId.get(20)?.duplicateCount).toBe(3);
    expect(byId.get(30)?.duplicateCount).toBe(99);
    expect(result.cardsChanged).toBe(2);
  });

  it("does not split the same body when only summary tags would differ", () => {
    // Callers pass fulltext only; summary/tag never enter the vector.
    const result = bucketNearDuplicateCards([
      card({ id: 1, fulltext: BODY }),
      card({ id: 2, fulltext: BODY }),
    ]);
    expect(result.assignments.every((row) => row.bucketId === 1)).toBe(true);
    expect(result.bucketsFormed).toBe(1);
  });

  it("keeps empty-body cards on their prior bucket without inventing a group", () => {
    const result = bucketNearDuplicateCards([
      card({ id: 1, fulltext: "", bucketId: 5, duplicateCount: 4 }),
      card({ id: 2, fulltext: BODY, duplicateCount: 1 }),
    ]);
    expect(result.assignments.find((row) => row.id === 1)).toEqual({
      id: 1,
      bucketId: 5,
      duplicateCount: 4,
      similarity: 0,
    });
    expect(result.assignments.find((row) => row.id === 2)?.bucketId).toBe(0);
  });

  it("reports no change when bucket ids already match the scan", () => {
    const result = bucketNearDuplicateCards([
      card({ id: 1, bucketId: 1 }),
      card({ id: 2, bucketId: 1 }),
    ]);
    expect(result.cardsChanged).toBe(0);
    expect(result.bucketsFormed).toBe(1);
  });
});

describe("mergeDuplicateBucketPage", () => {
  it("lets a later page join an earlier seed's bucket", () => {
    const prior = [card({ id: 1, fulltext: BODY, duplicateCount: 8 })];
    const page = [
      card({
        id: 9,
        fulltext: BODY.replace("strategic balance", "strategic balances"),
        duplicateCount: 2,
      }),
    ];
    const result = mergeDuplicateBucketPage(prior, page);
    expect(result.bucketsFormed).toBe(1);
    expect(result.assignments.map((row) => row.bucketId).sort()).toEqual([1, 1]);
    expect(result.assignments.find((row) => row.id === 9)?.duplicateCount).toBe(2);
  });
});
