/**
 * @fileoverview Near-duplicate bucketing for the debate-card corpus.
 *
 * Cards that are the same cut with different highlighting (markup / spoken)
 * or different summary tags still share the same unhighlighted `fulltext`.
 * This module builds sparse term-frequency vectors from that body text and
 * groups cards whose cosine similarity is at or above a threshold into one
 * `bucketId`, while leaving each card's read count (`duplicateCount`) alone.
 *
 * Reuses the same tokenize-then-vector idea as `llm-card-scoring`'s
 * uniqueness heuristic and `evidence-search-index`'s TF maps, with cosine
 * (the same metric `compute-cosine-similarity` uses in qwksearch) instead of
 * Jaccard so near-identical wording still matches when a few tokens differ.
 *
 * @module lib/card-duplicate-buckets
 */

/** Cosine at or above this counts two cards as near-duplicates. */
export const DEFAULT_DUPLICATE_COSINE_THRESHOLD = 0.92;

/** One corpus card as the bucketer sees it. */
export interface DuplicateBucketCard {
  id: number;
  /**
   * Unhighlighted body text. Prefer `fulltext` over `spoken` / markup so
   * highlighting variants of the same cut still match. Summary/tag lines are
   * intentionally omitted — different summary tags must not split a bucket.
   */
  fulltext: string;
  /** Read count (`debate_cards.duplicate_count`). Never rewritten by bucketing. */
  duplicateCount: number;
  /** Current `debate_cards.bucket_id` (0 = ungrouped). */
  bucketId: number;
}

/** One card's post-scan bucket assignment. */
export interface DuplicateBucketAssignment {
  id: number;
  bucketId: number;
  /** Echo of the input — callers must persist this value, never overwrite it. */
  duplicateCount: number;
  /** Cosine to the bucket's seed card; `1` for the seed itself. */
  similarity: number;
}

/** Result of bucketing a list of cards. */
export interface DuplicateBucketResult {
  assignments: DuplicateBucketAssignment[];
  /** Multi-card buckets formed (size ≥ 2). */
  bucketsFormed: number;
  /** Cards whose `bucketId` would change from the input. */
  cardsChanged: number;
}

/** Sparse TF vector plus its L2 norm. */
export interface CardTextVector {
  weights: Map<string, number>;
  norm: number;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9']+/g) ?? [];
}

/**
 * Normalizes card body text before vectorizing: lowercase, collapse
 * whitespace. Highlighting lives in markup/spoken, not here.
 */
export function normalizeCardBodyText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Builds a sparse term-frequency vector from card body text. */
export function buildCardTextVector(text: string): CardTextVector {
  const weights = new Map<string, number>();
  for (const token of tokenize(normalizeCardBodyText(text))) {
    weights.set(token, (weights.get(token) ?? 0) + 1);
  }
  let normSq = 0;
  for (const value of weights.values()) {
    normSq += value * value;
  }
  return { weights, norm: Math.sqrt(normSq) };
}

/**
 * Cosine similarity of two sparse TF vectors. Returns 0 when either vector
 * is empty (no comparable tokens).
 */
export function cardTextCosineSimilarity(a: CardTextVector, b: CardTextVector): number {
  if (a.norm === 0 || b.norm === 0) return 0;
  const [smaller, larger] = a.weights.size <= b.weights.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, weight] of smaller.weights) {
    const other = larger.weights.get(term);
    if (other) dot += weight * other;
  }
  return dot / (a.norm * b.norm);
}

/**
 * Blocking key so only likely near-duplicates are compared. Length band plus
 * the first dozen tokens keeps "same cut, different highlight/summary" in one
 * block while avoiding a full O(n²) pass over the corpus.
 */
export function cardDuplicateBlockKey(text: string): string {
  const normalized = normalizeCardBodyText(text);
  const tokens = tokenize(normalized).slice(0, 12);
  const lengthBand = Math.floor(normalized.length / 80);
  return `${lengthBand}|${tokens.join(" ")}`;
}

class UnionFind {
  private readonly parent = new Map<number, number>();

  add(id: number): void {
    if (!this.parent.has(id)) this.parent.set(id, id);
  }

  find(id: number): number {
    const parent = this.parent.get(id);
    if (parent === undefined) {
      this.parent.set(id, id);
      return id;
    }
    if (parent === id) return id;
    const root = this.find(parent);
    this.parent.set(id, root);
    return root;
  }

  union(a: number, b: number): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return;
    // Prefer the smaller id as the root so bucket ids stay stable.
    if (rootA < rootB) this.parent.set(rootB, rootA);
    else this.parent.set(rootA, rootB);
  }
}

/**
 * Groups near-duplicate cards into buckets by cosine similarity of their
 * body-text TF vectors. Singletons get `bucketId` 0; groups of two or more
 * share `min(id)`. Each assignment echoes the input `duplicateCount`
 * unchanged so a writer can preserve read counts.
 */
export function bucketNearDuplicateCards(
  cards: readonly DuplicateBucketCard[],
  threshold: number = DEFAULT_DUPLICATE_COSINE_THRESHOLD,
): DuplicateBucketResult {
  const usable = cards.filter((card) => normalizeCardBodyText(card.fulltext).length > 0);
  const byBlock = new Map<string, DuplicateBucketCard[]>();
  for (const card of usable) {
    const key = cardDuplicateBlockKey(card.fulltext);
    const group = byBlock.get(key);
    if (group) group.push(card);
    else byBlock.set(key, [card]);
  }

  const uf = new UnionFind();
  const vectors = new Map<number, CardTextVector>();
  const similarityToSeed = new Map<number, number>();

  for (const card of usable) {
    uf.add(card.id);
    vectors.set(card.id, buildCardTextVector(card.fulltext));
    similarityToSeed.set(card.id, 1);
  }

  for (const block of byBlock.values()) {
    if (block.length < 2) continue;
    for (let i = 0; i < block.length; i++) {
      const left = block[i]!;
      const leftVector = vectors.get(left.id)!;
      for (let j = i + 1; j < block.length; j++) {
        const right = block[j]!;
        const similarity = cardTextCosineSimilarity(leftVector, vectors.get(right.id)!);
        if (similarity < threshold) continue;
        uf.union(left.id, right.id);
        // Track best similarity seen for reporting (to whichever partner).
        similarityToSeed.set(left.id, Math.max(similarityToSeed.get(left.id) ?? 0, similarity));
        similarityToSeed.set(right.id, Math.max(similarityToSeed.get(right.id) ?? 0, similarity));
      }
    }
  }

  const membersByRoot = new Map<number, number[]>();
  for (const card of usable) {
    const root = uf.find(card.id);
    const members = membersByRoot.get(root);
    if (members) members.push(card.id);
    else membersByRoot.set(root, [card.id]);
  }

  const assignedBucket = new Map<number, number>();
  let bucketsFormed = 0;
  for (const [root, members] of membersByRoot) {
    if (members.length < 2) {
      assignedBucket.set(root, 0);
      continue;
    }
    bucketsFormed += 1;
    const bucketId = Math.min(...members);
    for (const id of members) assignedBucket.set(id, bucketId);
  }

  // Cards with no usable body stay on their prior bucket id (usually 0).
  const byId = new Map(cards.map((card) => [card.id, card]));
  const assignments: DuplicateBucketAssignment[] = cards.map((card) => {
    const bucketId = assignedBucket.has(card.id)
      ? assignedBucket.get(card.id)!
      : card.bucketId;
    return {
      id: card.id,
      bucketId,
      duplicateCount: card.duplicateCount,
      similarity: similarityToSeed.get(card.id) ?? (normalizeCardBodyText(card.fulltext) ? 1 : 0),
    };
  });

  let cardsChanged = 0;
  for (const assignment of assignments) {
    const prior = byId.get(assignment.id);
    if (prior && prior.bucketId !== assignment.bucketId) cardsChanged += 1;
  }

  return { assignments, bucketsFormed, cardsChanged };
}

/**
 * Merges a new page of cards into an existing set of bucket assignments,
 * re-running near-duplicate detection over the combined set. Used by the
 * admin scan so each page can reuse representatives already seen.
 */
export function mergeDuplicateBucketPage(
  prior: readonly DuplicateBucketCard[],
  page: readonly DuplicateBucketCard[],
  threshold: number = DEFAULT_DUPLICATE_COSINE_THRESHOLD,
): DuplicateBucketResult {
  const byId = new Map<number, DuplicateBucketCard>();
  for (const card of prior) byId.set(card.id, card);
  for (const card of page) byId.set(card.id, card);
  return bucketNearDuplicateCards([...byId.values()], threshold);
}
