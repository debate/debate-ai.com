/**
 * @file search-route.ts
 * @description API route for documentation search, mounted by the web app at
 * `app/docs/api/docs-search/route.ts`. The dialog sends `?query=` and this
 * handler returns matching records. The previous static export shipped the
 * whole ZBSearch database to the browser (~7.7 MB / 1.8 MB gzip, 7.7k
 * records), so the first keystroke waited on that download, JSON parse, and
 * index load.
 */
import { source } from '../lib/fumadocs/source';
import { createFromSource } from 'fumadocs-core/search/server';

export const { GET } = createFromSource(source);
