/**
 * @file editorial-board.ts
 * @description The Debate Argument Intelligence Journal's editorial board, as
 * data. The Editorial board section of the Call for Papers page
 * (`content/docs/journal/call-for-papers.mdx`, `#editorial-board`) renders `<EditorialBoard />`, which reads {@link EDITORIAL_BOARD}.
 *
 * To add someone, append an entry below; nothing else needs to change. No
 * board has been announced, so the list is empty and the section shows its
 * empty-state message. Only add people who have agreed to serve, with the
 * role and affiliation they have approved.
 */

/** One member of the editorial board. */
export interface EditorialBoardMember {
  /** Full name as it should be printed. */
  name: string
  /** Role on the board, e.g. "Editor" or "Associate Editor". */
  role: string
  /** Institution or organization, as approved by the member. */
  affiliation: string
  /** Optional profile or institutional page. */
  url?: string
}

/** Members in display order. Empty until a board is announced. */
export const EDITORIAL_BOARD: readonly EditorialBoardMember[] = []
