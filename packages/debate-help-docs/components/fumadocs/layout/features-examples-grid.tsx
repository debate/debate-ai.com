/**
 * @file features-examples-grid.tsx
 * @description Card grid of Features help-guide pages — the "similar examples"
 * catalog feel from Untitled UI docs, using Debate AI tokens and Fumadocs links.
 */
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import {
  FEATURE_NAV_GROUPS,
  FEATURES_CATALOG,
  featureDocsUrl,
  featureEntriesInGroup,
  relatedFeatureEntries,
  type FeatureCatalogEntry,
  type FeatureNavGroup,
} from '../../../lib/fumadocs/features-catalog';

function ExampleCard({ entry }: { entry: FeatureCatalogEntry }) {
  return (
    <Link
      href={featureDocsUrl(entry.slug)}
      className="features-example-card group flex flex-col rounded-xl border border-fd-border bg-fd-card/40 p-4 transition-colors hover:bg-fd-accent/40 hover:border-fd-border"
    >
      <span className="text-[11px] font-medium uppercase tracking-wide text-fd-muted-foreground">
        {entry.group}
      </span>
      <span className="mt-1 text-sm font-semibold text-fd-foreground group-hover:text-fd-primary">
        {entry.title}
      </span>
      <span className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-fd-muted-foreground">
        {entry.description}
      </span>
      <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-fd-primary">
        Open guide
        <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
    </Link>
  );
}

/** Full Features catalog, grouped — for the Features index page. */
export function FeaturesExamplesCatalog() {
  const groups = FEATURE_NAV_GROUPS.filter(
    (group) => group !== 'Overview' && featureEntriesInGroup(group).length > 0,
  );

  return (
    <section className="features-examples-catalog not-prose mt-10 space-y-8 border-t border-fd-border pt-8">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-fd-foreground">Feature guides</h2>
        <p className="mt-1.5 text-sm text-fd-muted-foreground">
          Browse every Help Guide page by product area — the same groups as the sidebar.
        </p>
      </div>
      {groups.map((group) => (
        <GroupSection key={group} group={group} entries={featureEntriesInGroup(group)} />
      ))}
    </section>
  );
}

function GroupSection({
  group,
  entries,
}: {
  group: FeatureNavGroup;
  entries: FeatureCatalogEntry[];
}) {
  return (
    <div>
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-fd-muted-foreground">
        {group}
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {entries.map((entry) => (
          <ExampleCard key={entry.slug} entry={entry} />
        ))}
      </div>
    </div>
  );
}

/** Related Features cards for the bottom of a Features page. */
export function FeaturesRelatedExamples({ slug }: { slug: string }) {
  const related = relatedFeatureEntries(slug);
  if (related.length === 0) return null;

  return (
    <section
      className="features-related-examples not-prose mt-12 space-y-4 border-t border-fd-border pt-8"
      aria-labelledby="features-related-heading"
    >
      <div>
        <h2 id="features-related-heading" className="text-lg font-semibold tracking-tight text-fd-foreground">
          Related guides
        </h2>
        <p className="mt-1.5 text-sm text-fd-muted-foreground">
          More Help Guide pages in the same workflows.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {related.map((entry) => (
          <ExampleCard key={entry.slug} entry={entry} />
        ))}
      </div>
    </section>
  );
}

/** Compact strip of every catalog entry (excluding index), for tests / tooling. */
export function featuresCatalogTitles(): string[] {
  return FEATURES_CATALOG.filter((entry) => entry.slug !== 'index').map((entry) => entry.title);
}
