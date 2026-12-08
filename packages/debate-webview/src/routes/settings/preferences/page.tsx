import { redirect } from "next/navigation"

/**
 * `/settings/preferences` — display preferences (font size, font family,
 * color theme, light/dark) used to live on this page, then on Settings →
 * General. They now live on Settings → Interfaces (with sound effects; debate
 * style is on Debate Account), so this route only redirects there, keeping
 * old links and bookmarks working.
 */
export default function DebatePreferencesPage(): never {
  redirect("/settings?category=interfaces")
}
