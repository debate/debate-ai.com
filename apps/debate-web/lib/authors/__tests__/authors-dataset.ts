/**
 * Authors dataset for unit tests: rebuilt from the docs MDX, the same source
 * `bun run db:sync:authors` uses. The committed JSON snapshot is gone.
 */
import { buildAuthorsDataset } from "@debate-ai/help-docs/lib/authors/collect-authors";
import type { AuthorsDataset } from "@debate-ai/help-docs/lib/authors/types";

let cached: AuthorsDataset | undefined;

export function authorsDatasetForTests(): AuthorsDataset {
  cached ??= buildAuthorsDataset();
  return cached;
}
