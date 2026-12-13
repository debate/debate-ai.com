"use client"
/**
 * @file docs-page-header.tsx
 * @description The top of every docs page: sticky breadcrumbs, then the page
 * title (with optional prev/next), description, and "Built with" chips — the
 * Untitled UI docs chrome pattern, using Debate AI / Fumadocs tokens.
 *
 * Hovering (or tabbing to) a crumb opens a dropdown of everything at that
 * level of the tree, so a reader can jump to a sibling section or page
 * without the sidebar. Pure CSS (`group-hover` / `group-focus-within`), so
 * it needs no client logic for the crumbs themselves. The component is a
 * client module so suggest-edit mode can hide the title while
 * `react-reason-editor` owns the page body.
 *
 * The page's own leading `#` heading is dropped when it repeats this title
 * (`lib/mdx/remark-drop-title-heading.ts`), so the title shows once.
 */
import Link from 'next/link';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PageBreadcrumb } from '../../../lib/fumadocs/page-breadcrumbs';
import type { FeatureBuiltWithChip } from '../../../lib/fumadocs/features-catalog';
import type { PageNeighbour } from '../../../lib/fumadocs/page-neighbours';
import { useSuggestEditsOptional } from '../../guides/suggest-edits-context';

export function DocsPageHeader({
  title,
  breadcrumbs,
  description,
  builtWith,
  previous,
  next,
}: {
  title: ReactNode;
  breadcrumbs: PageBreadcrumb[];
  /** Frontmatter / catalog blurb under the H1. */
  description?: string;
  /** Optional stack / surface chips ("Built with"). */
  builtWith?: FeatureBuiltWithChip[];
  previous?: PageNeighbour;
  next?: PageNeighbour;
}) {
  // Suggest-edit mode owns the page body; hide the title so it isn't duplicated
  // above the reason-editor surface.
  const suggest = useSuggestEditsOptional();
  if (suggest?.editing) return null;

  const hasMeta = Boolean(description) || (builtWith && builtWith.length > 0);
  const hasNeighbours = Boolean(previous || next);

  return (
    <header className="docs-page-header not-prose flex flex-col gap-3 pb-4 pt-2">
      {breadcrumbs.length > 0 && (
        <nav
          aria-label="Breadcrumb"
          className="docs-page-breadcrumbs sticky top-[var(--fd-header-height,3.5rem)] z-20 -mx-1 border-b border-fd-border/70 bg-fd-background/90 px-1 py-2 backdrop-blur-sm"
        >
          <ol className="flex flex-wrap items-center gap-0.5 text-sm text-fd-muted-foreground">
            {breadcrumbs.map((crumb, i) => {
              const last = i === breadcrumbs.length - 1;
              return (
                <li key={i} className="flex min-w-0 items-center gap-0.5">
                  <Crumb crumb={crumb} last={last} />
                  {!last && <ChevronRight className="size-3.5 shrink-0 opacity-60" aria-hidden />}
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-balance text-2xl font-semibold tracking-tight text-fd-foreground md:text-3xl">
          {title}
        </h1>
        {hasNeighbours && (
          <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
            <NeighbourButton neighbour={previous} direction="previous" />
            <NeighbourButton neighbour={next} direction="next" />
          </div>
        )}
      </div>

      {hasMeta && (
        <div className="flex flex-col gap-3">
          {description ? (
            <p className="max-w-3xl text-sm leading-relaxed text-fd-muted-foreground md:text-[15px]">
              {description}
            </p>
          ) : null}
          {builtWith && builtWith.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2" aria-label="Built with">
              <span className="text-xs font-medium text-fd-muted-foreground">Built with</span>
              {builtWith.map((chip) =>
                chip.href ? (
                  <Link
                    key={chip.label}
                    href={chip.href}
                    className="inline-flex items-center rounded-md border border-fd-border bg-fd-secondary/40 px-2 py-0.5 text-xs font-medium text-fd-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
                  >
                    {chip.label}
                  </Link>
                ) : (
                  <span
                    key={chip.label}
                    className="inline-flex items-center rounded-md border border-fd-border bg-fd-secondary/40 px-2 py-0.5 text-xs font-medium text-fd-foreground"
                  >
                    {chip.label}
                  </span>
                ),
              )}
            </div>
          ) : null}
        </div>
      )}
    </header>
  );
}

function NeighbourButton({
  neighbour,
  direction,
}: {
  neighbour?: PageNeighbour;
  direction: 'previous' | 'next';
}) {
  const label = direction === 'previous' ? 'Previous page' : 'Next page';
  const Icon = direction === 'previous' ? ChevronLeft : ChevronRight;
  const className =
    'inline-flex size-8 items-center justify-center rounded-md border border-fd-border bg-fd-background text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground disabled:pointer-events-none disabled:opacity-40';

  if (!neighbour) {
    return (
      <span className={className} aria-disabled="true" title={label}>
        <Icon className="size-4" aria-hidden />
      </span>
    );
  }

  return (
    <Link href={neighbour.url} className={className} title={String(neighbour.name)} aria-label={`${label}: ${String(neighbour.name)}`}>
      <Icon className="size-4" aria-hidden />
    </Link>
  );
}

function Crumb({ crumb, last }: { crumb: PageBreadcrumb; last: boolean }) {
  const label = (
    <span className="max-w-[16rem] truncate">{crumb.name}</span>
  );
  const others = crumb.siblings.length > 1;
  const triggerClass = `inline-flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground ${
    last ? 'font-medium text-fd-foreground' : ''
  }`;

  return (
    <div className="group relative min-w-0">
      {crumb.url ? (
        <Link href={crumb.url} className={triggerClass} aria-current={last ? 'page' : undefined}>
          {label}
          {others && <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />}
        </Link>
      ) : (
        <span className={triggerClass} tabIndex={others ? 0 : undefined}>
          {label}
          {others && <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />}
        </span>
      )}
      {others && (
        // The top padding bridges the gap to the trigger, so the pointer can
        // travel down into the menu without it closing.
        <div className="invisible absolute start-0 top-full z-50 pt-1 opacity-0 transition-opacity duration-100 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
          <ul className="max-h-80 min-w-56 max-w-sm overflow-y-auto rounded-lg border bg-fd-popover p-1 text-fd-popover-foreground shadow-lg">
            {crumb.siblings.map((sibling) => (
              <li key={sibling.url}>
                <Link
                  href={sibling.url}
                  aria-current={sibling.current ? 'true' : undefined}
                  className={`block truncate rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground ${
                    sibling.current ? 'bg-fd-primary/10 font-medium text-fd-primary' : ''
                  }`}
                >
                  {sibling.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
