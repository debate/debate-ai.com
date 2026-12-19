# @debate-ai/emails

Debate AI's transactional emails, written with [React Email](https://react.email).

| Template id | Email | Sent by |
| --- | --- | --- |
| `welcome` | Welcome to Debate AI, with the tools most people start with | admin list send |
| `welcome-digest` | Welcome tools plus tip rounds and top files from the monthly digest | admin list send |
| `file-invite` | Someone invited you to collaborate on a file | `POST /api/card-shares` |
| `round-invite` | Someone invited you to a debate round | `POST /api/rounds/invite` |
| `coach-features` | What coaches get: managing a research team, coaching programs and more | nothing yet |
| `school-setup-prep-drills` | Claim a school page and start Practice Drills from a flowed round | nothing yet |
| `topic-announcement` | Announces a debate topic (name, season or year, link to `/topics`) | nothing yet |
| `digest` | Every month: tip rounds (top 5) and top files (latest 2) per format, plus rankings and tools | the monthly cron (`apps/debate-web/lib/digest/`) |

```ts
import { renderEmail } from "@debate-ai/emails";

const { subject, html, text } = await renderEmail("round-invite", {
  inviterName: "Alex Chen",
  tournamentName: "Harvard",
  roundLevel: "Octafinals",
  link: "/debate/2026-harvard/octas",
  baseUrl: new URL(request.url).origin,
});
await resend.emails.send({ from, to, subject, html, text });
```

A topic announcement uses the same renderer. Placeholders are `topic`,
`season` (season or year) and `link` (defaults to `/topics`):

```ts
const announcement = await renderEmail("topic-announcement", {
  topic: "National Health Insurance",
  season: "2026–27",
  link: "/topics",
  baseUrl: new URL(request.url).origin,
});
```

Pass `baseUrl` (the request's origin) so links and the logo point at the
deployment that sent the email; it falls back to `https://d.ebate.app`. The
logo is the app's `/logo.png`, the root copy of `@debate-ai/icons/brand`'s
wordmark, because mail clients need an absolute image URL.

Every template exports sample `PreviewProps`. `renderEmailPreview(id)`
renders a template with them, and the admin panel's **Emails** section
(`/admin#settings/emails`) shows the HTML and plain-text parts and can send a test to
the signed-in admin.

Admin-written emails (the saved templates in the Emails section's **Compose and
send** tab) are plain-text subject and body rendered by `renderCustomEmail`
inside the same layout, so they always carry the unsubscribe footer. The body
format (`# heading`, `[label](url)` links and buttons, blank-line paragraphs) is
documented in `src/custom-body.ts`; `EMAIL_TEMPLATE_STARTERS` are the Welcome
and Welcome + digest emails as that text (no recipient name).

Rendering uses `@react-email/render`, whose `workerd` export condition picks
its edge build on Cloudflare Workers. It needs `react-dom/server`, so it
can't run in a React Server Components environment: in the web app, route
handlers render through `apps/debate-web/lib/emails/render.ts`, which runs
it in the Worker's ssr environment.

To add a template, write it under `src/templates/`, wrap it in
`EmailLayout`, give it `PreviewProps`, and register it in `src/registry.tsx`.
