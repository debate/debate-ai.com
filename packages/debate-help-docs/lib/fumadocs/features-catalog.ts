/**
 * @file features-catalog.ts
 * @description Catalog metadata for Help Guide (Features) pages: nav groups,
 * "Built with" chips, and related-example cards. Mirrors the structure of
 * Untitled UI component docs (section groups + page chrome + similar examples)
 * without copying that product's branding.
 */
import { withBasePath } from './base-path';

/** A small linked chip under a Features page title ("Built with …"). */
export interface FeatureBuiltWithChip {
  label: string;
  /** Optional docs or app URL; omit for a non-linking chip. */
  href?: string;
}

/** One card in the Features examples / related grid. */
export interface FeatureCatalogEntry {
  /** Last slug segment under `/docs/features/…`. */
  slug: string;
  title: string;
  description: string;
  /** Sidebar / catalog section label. */
  group: FeatureNavGroup;
  builtWith: FeatureBuiltWithChip[];
  /** Other feature slugs to suggest as related examples. */
  related: string[];
}

/**
 * Sidebar section labels for Features (Untitled UI–style collapsible groups,
 * Debate AI wording). Order matches `content/docs/features/meta.json`.
 */
export const FEATURE_NAV_GROUPS = [
  'Overview',
  'Product',
  'Practice & coaching',
  'Collaboration',
  'Reference',
  'Admin',
] as const;

export type FeatureNavGroup = (typeof FEATURE_NAV_GROUPS)[number];

/** Catalog for top-level Features help-guide pages (not tournaments-admin children). */
export const FEATURES_CATALOG: FeatureCatalogEntry[] = [
  {
    slug: 'index',
    title: 'Introduction',
    description:
      'Documentation for the debate-ai.com monorepo — CARDS, FIAT, LEARN, STREAM, and REASON',
    group: 'Overview',
    builtWith: [
      { label: 'Fumadocs', href: 'https://fumadocs.dev' },
      { label: 'Debate AI', href: 'https://debate-ai.com' },
    ],
    related: ['rounds', 'research', 'videos', 'plugin-tools'],
  },
  {
    slug: 'rounds',
    title: 'Debate Rounds',
    description: 'Core debate round features including practice, AI opponents, and cloud save',
    group: 'Product',
    builtWith: [
      { label: 'FIAT', href: 'https://debate-ai.com/debate' },
      { label: 'Practice vs AI', href: 'https://debate-ai.com/practice/versus-ai' },
    ],
    related: ['flow', 'ai-coach', 'tournaments-debaters'],
  },
  {
    slug: 'flow',
    title: 'Flow & Speech Documents',
    description: 'Flow annotations, speech documents, and cloud synchronization',
    group: 'Product',
    builtWith: [
      { label: 'ebb flow', href: withBasePath('/features/flow') },
      { label: 'Speech docs', href: 'https://debate-ai.com/speech-documents' },
    ],
    related: ['rounds', 'research', 'cite-format'],
  },
  {
    slug: 'research',
    title: 'Research & Evidence',
    description: 'Argument libraries, evidence management, card imports, and research tools',
    group: 'Product',
    builtWith: [
      { label: 'CARDS', href: 'https://debate-ai.com/research/cards' },
      { label: 'Prep Tools', href: 'https://debate-ai.com/research' },
    ],
    related: ['cite-format', 'team-collaboration', 'plugin-tools'],
  },
  {
    slug: 'videos',
    title: 'Video Library',
    description: 'Video library, watch pages, topic statistics, and native wrapper',
    group: 'Product',
    builtWith: [
      { label: 'LEARN', href: 'https://debate-ai.com/videos' },
      { label: 'YouTube' },
    ],
    related: ['rounds', 'tournaments-debaters', 'ai-coach'],
  },
  {
    slug: 'tournaments-debaters',
    title: 'Tournaments & Judging',
    description: 'Tournament management, judge profiles, opponent scouting, and practice drills',
    group: 'Product',
    builtWith: [
      { label: 'Tabroom', href: 'https://www.tabroom.com/' },
      { label: 'Rankings', href: 'https://debate-ai.com/rank' },
    ],
    related: ['rounds', 'ai-coach', 'team-collaboration'],
  },
  {
    slug: 'ai-coach',
    title: 'AI Coaching',
    description: 'AI-powered coaching, outcome responses, and LLM features',
    group: 'Practice & coaching',
    builtWith: [
      { label: 'Coach Workspace', href: 'https://debate-ai.com/coaching' },
      { label: 'Practice drills', href: 'https://debate-ai.com/practice/drills' },
    ],
    related: ['rounds', 'tournaments-debaters', 'team-collaboration'],
  },
  {
    slug: 'team-collaboration',
    title: 'Team & Collaboration',
    description: 'Team features, collaboration tools, activity feeds, and social features',
    group: 'Collaboration',
    builtWith: [
      { label: 'Prep room', href: 'https://debate-ai.com/research' },
      { label: 'Community' },
    ],
    related: ['research', 'ai-coach', 'app-ui'],
  },
  {
    slug: 'app-ui',
    title: 'UI & Navigation',
    description: 'App navigation, settings, editor features, and offline support',
    group: 'Collaboration',
    builtWith: [
      { label: 'Debate Editor' },
      { label: 'MCP', href: withBasePath('/features/app-ui#mcp-server') },
    ],
    related: ['plugin-tools', 'flow', 'research'],
  },
  {
    slug: 'plugin-tools',
    title: 'Plugin Tools & Apps Marketplace',
    description:
      'Build third-party tools on the Debate AI API, publish them, and install them from the Debate apps marketplace',
    group: 'Collaboration',
    builtWith: [
      { label: 'REST API', href: 'https://debate-ai.com/api' },
      { label: 'MCP', href: 'https://debate-ai.com/api/mcp' },
      { label: 'Debate Editor' },
    ],
    related: ['app-ui', 'research', 'team-collaboration'],
  },
  {
    slug: 'cite-format',
    title: 'Cite Format',
    description:
      'How debate cards are cited, the Chicago style rules, the Research Paper refDoc standard, and the words that introduce a quote',
    group: 'Reference',
    builtWith: [{ label: 'Chicago' }, { label: 'CARDS', href: 'https://debate-ai.com/research/cards' }],
    related: ['research', 'flow', 'plugin-tools'],
  },
  {
    slug: 'history',
    title: 'History Changelog',
    description: 'Product changelog and recent Feature Guide updates',
    group: 'Reference',
    builtWith: [{ label: 'Debate AI', href: 'https://debate-ai.com' }],
    related: ['index', 'app-ui', 'plugin-tools'],
  },
  {
    slug: 'tournaments-admin',
    title: 'Tournament Admin',
    description: 'Host and tab a tournament: entries, pairing, judging, results, and public pages',
    group: 'Admin',
    builtWith: [
      { label: 'Tournaments', href: 'https://debate-ai.com/tournaments' },
      { label: 'Tabroom', href: 'https://www.tabroom.com/' },
    ],
    related: ['tournaments-debaters', 'rounds', 'team-collaboration'],
  },
];

const bySlug = new Map(FEATURES_CATALOG.map((entry) => [entry.slug, entry]));

/** Catalog row for a Features page slug (`plugin-tools`, `index`, …). */
export function getFeatureCatalogEntry(slug: string | undefined): FeatureCatalogEntry | undefined {
  if (!slug) return undefined;
  return bySlug.get(slug);
}

/** Whether a docs slug path is under the Features help guide. */
export function isFeaturesDocsSlug(slug: string[] | undefined): boolean {
  return slug?.[0] === 'features';
}

/**
 * The Features catalog slug for a docs page path.
 * `/docs/features` → `index`; `/docs/features/plugin-tools` → `plugin-tools`;
 * nested admin pages map to `tournaments-admin`.
 */
export function featureCatalogSlug(slug: string[] | undefined): string | undefined {
  if (!isFeaturesDocsSlug(slug)) return undefined;
  if (slug!.length === 1) return 'index';
  if (slug![1] === 'tournaments-admin') return 'tournaments-admin';
  if (slug!.length === 2) return slug![1];
  return undefined;
}

/** Related catalog cards for a Features page (excludes the page itself). */
export function relatedFeatureEntries(slug: string | undefined): FeatureCatalogEntry[] {
  const entry = getFeatureCatalogEntry(slug);
  if (!entry) return [];
  return entry.related
    .map((relatedSlug) => bySlug.get(relatedSlug))
    .filter((related): related is FeatureCatalogEntry => related != null && related.slug !== slug);
}

/** All catalog entries in a nav group, for the Features index grid. */
export function featureEntriesInGroup(group: FeatureNavGroup): FeatureCatalogEntry[] {
  return FEATURES_CATALOG.filter((entry) => entry.group === group && entry.slug !== 'index');
}

/** Absolute docs URL for a Features catalog slug. */
export function featureDocsUrl(slug: string): string {
  if (slug === 'index') return withBasePath('/features');
  return withBasePath(`/features/${slug}`);
}
