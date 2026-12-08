/**
 * @file editorial-board.ts
 * @description The Debate Argument Intelligence Journal's editorial board, as
 * data. When a board is announced, add members here and restore the Editorial
 * board section on the Call for Papers page
 * (`content/docs/journal/call-for-papers.mdx`) with `<EditorialBoard />`.
 *
 * To add someone, append an entry below; nothing else needs to change. Only add
 * people who have agreed to serve, with the role and affiliation they have
 * approved.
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
