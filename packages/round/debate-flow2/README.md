# @debate-ai/flow2

`flow2` is a friendly, guided Public Forum flow sheet for lay judges and new debaters,
mounted at `/flow2` in `apps/debate-web`.

## What it includes

- **Step-by-step PF round guide** across all 11 speeches and crossfires for both
  **Pro speaks 1st** and **Con speaks 1st** speaking orders.
- **Built-in speech timer and 3-minute per-team prep timers** with drift-free timestamp
  countdowns, audio chimes, and polite screen-reader announcements.
- **Two-sheet or stacked flow view** (`Pro sheet`, `Con sheet`, `Both sheets`) with
  **Focus mode** that dims non-current speeches while keeping text contrast high.
- **Structured sub-points per cell**: press `Enter` to add a sub-point, `Backspace` on an
  empty sub-point to remove it, tap the tag badge to cycle `1` / `T` (Turn) / `⚖` (Weighing),
  mark arguments **💤 dropped**, **➜ extended**, or **⭐ key** (or press `Ctrl/Cmd+D`,
  `Ctrl/Cmd+E`, `Ctrl/Cmd+K`), and click `↳` to create a reply linked to the next speech.
- **Automatic flow helpers**: mint extended-thread connectors across extended columns,
  dashed `⚠️ Unanswered?` reminders on skipped responses, and a Ballot section listing
  arguments that look dropped.
- **Decision & export**: pick a winner, write a Reason for Decision, copy a formatted
  decision summary, print a clean two-page landscape paper flow + ballot, or connect an
  OpenRouter account (tab-local `sessionStorage`) to draft an RFD and team feedback.
- **Local-first auto-save** in `localStorage` (`flow2-round-v1`, `flow2-progress-v1`) with
  unreadable-save backup and multi-tab overwrite protection.

## Usage

```tsx
import { Flow2App } from "@debate-ai/flow2";

export default function Flow2Page() {
  return <Flow2App />;
}
```
