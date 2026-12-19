/**
 * @file dev-search-route.ts
 * @description Search endpoint for the developer docs only, mounted by the web
 * app at `app/docs/dev/api/search/route.ts`. The search dialog asks this one
 * instead of `/docs/api/docs-search` while a /docs/dev page is open, so the
 * two sites' search results never mix. Same query-string contract as the
 * user docs route: the browser does not download a static index.
 */
import { devSource } from '../lib/fumadocs/dev-source';
import { createFromSource } from 'fumadocs-core/search/server';

export const { GET } = createFromSource(devSource);
