import { redirect } from "next/navigation"

/**
 * `/settings/preferences` — the app's display preferences (font size, font
 * family, color theme, light/dark; debate style is on Debate Account) used to
 * live on this page. They are now the General tab of `/settings`, so this
 * route only redirects there, keeping old links and bookmarks working.
 */
export default function DebatePreferencesPage(): never {
  redirect("/settings?category=preferences")
}
