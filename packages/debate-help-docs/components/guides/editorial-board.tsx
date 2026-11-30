/**
 * @file editorial-board.tsx
 * @description Renders the journal's editorial board from
 * `lib/journal/editorial-board.ts`. With no members it shows an empty-state
 * message rather than inventing people. Registered in `mdx-components.tsx`.
 */
import {
  EDITORIAL_BOARD,
  type EditorialBoardMember,
} from "../../lib/journal/editorial-board"

export const BOARD_EMPTY_MESSAGE =
  "The editorial board has not been announced yet. Members will be listed here, with their roles and affiliations, once they are confirmed."

export function EditorialBoard({
  members = EDITORIAL_BOARD,
}: {
  members?: readonly EditorialBoardMember[]
}) {
  if (members.length === 0) {
    return (
      <p
        role="status"
        className="not-prose my-4 rounded-lg border border-dashed bg-fd-card p-4 text-sm text-fd-muted-foreground"
      >
        {BOARD_EMPTY_MESSAGE}
      </p>
    )
  }

  return (
    <ul
      aria-label="Editorial board members"
      className="not-prose my-4 grid gap-3 sm:grid-cols-2"
    >
      {members.map((member) => (
        <li
          key={`${member.name}-${member.role}`}
          className="rounded-lg border bg-fd-card p-4 text-fd-card-foreground"
        >
          <p className="font-semibold text-fd-foreground">
            {member.url ? (
              <a href={member.url} className="text-fd-primary hover:underline">
                {member.name}
              </a>
            ) : (
              member.name
            )}
          </p>
          <p className="text-sm text-fd-muted-foreground">{member.role}</p>
          <p className="text-sm text-fd-muted-foreground">{member.affiliation}</p>
        </li>
      ))}
    </ul>
  )
}
