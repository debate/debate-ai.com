# CLAUDE.md — `debate-file-market`

Public (`@debate-ai/` scope). Selling research files for real-money wallet
balance. Entry `src/index.ts` (outline preview, prices, top-ups, types),
browser calls at `debate-file-market/client`, tests in `test/`. User doc:
`packages/platform/debate-help-docs/content/docs/features/research#file-market.mdx`.

## What lives where

- **Here**: pure code only. `outline.ts` (the free preview: `h1`–`h4`
  headings, i.e. pocket/hat/block/tag, never card text), `pricing.ts`
  (price limits, `parseSellRequest`), `topups.ts` (the $10 option and its Payment Link,
  `topUpCheckoutUrl` which tags it, `topUpForEvent`), `types.ts`,
  `client.ts`, and `migrations/` (the D1 tables).
- **`apps/debate-ai.com`**: `app/api/market/**` (routes),
  `lib/market/queries.ts` (wallets, ledger, listings, purchases), and the
  top-up branch of `app/api/stripe/webhook/route.ts`.
- **Here, `src/ui/`** (`@debate-ai/file-market/ui`): the market board,
  the listing view (the route passes `editorHref`, since the editor's URLs
  belong to `debate-webview`), the wallet card, the outline preview and
  `listingHref`. A copy of the shadcn `Button` sits in `src/ui/primitives/`.
- **`debate-reason-docs`**: `src/market/SellFileDialog.tsx` (it reads the
  open documents from the REASON docs provider), the "Sell…" item in
  `src/docs/file-manager/FileTree.tsx` and the Sell button in
  `src/editor/ShareWithContacts.tsx`.
- **`debate-webview`**: `routes/market/` (`/research/market`,
  `/research/market/[id]`).

## Things that bite

- **This is real money.** Balances are US cents. A wallet is only ever
  credited by a verified Stripe webhook (`creditTopUp`, once per Checkout
  Session via the unique `wallet_transactions.ref`) or by a sale. Never add a
  route that credits a wallet from a client request.
- **Top-ups are a Stripe Payment Link** ("Debate AI $10 Credit") opened with
  `client_reference_id` = user id. The webhook recognises it as a paid
  `payment`-mode session with a `payment_link` whose pre-tax subtotal equals a
  top-up amount (Managed Payments may add tax). Only `STRIPE_WEBHOOK_SECRET`
  is needed; without it the button shows as unavailable and
  `/api/market/top-up` answers 503. Changing the amount means a new Payment
  Link in the Stripe dashboard and a new `TOP_UPS` entry.
- **The tables are declared twice**: in the app's `schema.ts` and in
  `migrations/`. Change both; `apps/debate-ai.com/lib/market/__tests__/queries.test.ts`
  fails when they drift. Never edit an applied migration; add `0002_…`.
- **Every balance write is guarded** (D1 has no interactive transactions):
  the debit only lands while `balance_cents >= price`, and a purchase that
  loses the `file_purchases` key race refunds itself.
- **A listing is a snapshot** of the seller's document at the time they chose
  "Sell…". Editing the original doesn't change what buyers get until the
  seller sells it again.
- **The outline of a `.cmir` upload is worked out in the browser** (only the
  Debate Editor engine can read it) and sent with the sell request; the server
  sanitizes it. HTML documents are read server-side when no outline is sent.
- **Impact files shrink cite lines in the preview** (`previewOutlineForFile`).
  A title with the word impact or impacts keeps only the short cite
  (`Ratner 84`): the cite regex drops the parenthetical, and the qualifications
  between the short cite and that parenthesis go with it. The stored file
  buyers receive is unchanged. Applied when listing and when reading a listing,
  so an older snapshot still previews short cites.

## Research publishers

`src/publishers.ts` (parsing, limits, wire types), `src/ui/PublisherView.tsx`
(the `/research/publishers/<slug>` page), and the publisher calls in
`client.ts`. Queries are `apps/debate-web/lib/market/publishers.ts`, which
creates its three tables on first use (no migration; its test checks the DDL
against `schema.ts`). Subscriptions reuse the guarded `debit`/`credit` from
`lib/market/queries.ts`; the subscription row is claimed before the wallet is
touched, so never charge before that claim. The sidebar note and edit dialog
are in `debate-reason-docs/src/docs/metadata/`. Internals:
`packages/platform/debate-help-docs/dev-docs/internals/research-publishers.mdx`.
