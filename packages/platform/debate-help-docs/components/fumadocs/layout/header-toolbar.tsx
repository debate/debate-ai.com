'use client';
/**
 * @file header-toolbar.tsx
 * @description The docs page toolbar (Navigation, Ask AI, Edit / Synergy tools,
 * Info, then Appearance), shown in the docs header right after the Search
 * button. The page puts its Navigation menu (`page-navigation-menu.tsx`) first
 * and Appearance last (after Info) via `ThemesToolbarButton`.
 *
 * The buttons belong to the page (they need its Markdown URL, title, stats),
 * but the header belongs to the layout. So the layout's search slot,
 * `SearchWithToolbarSlot`, renders a Search button (in the toolbar's own
 * style, in place of fumadocs' search box) followed by an empty
 * `#docs-header-toolbar`, and the page's `HeaderToolbar` portals its buttons
 * into it. On narrow screens (and wherever the slot is missing, e.g. the dev
 * docs) the toolbar stays in the page body instead, under the title.
 *
 * On wide docs pages with an "On this page" column, `styles/docs.css` keeps
 * `#nd-subnav` as one sticky topbar spanning the article + TOC columns, with
 * Search + page tools (Appearance after Info) in a single horizontal row.
 * The toolbar uses `flex-nowrap` (plus shrink / overflow-x scroll) so browser
 * zoom never wraps or stacks Navigation / Ask AI / Marks / Voice / References /
 * Info / Appearance. CSS also collapses fumadocs' empty trailing `flex-1`
 * chrome and flattens `#docs-header-toolbar` with `display: contents` at every
 * width so the row is not halved under zoom. Open tool panels retarget that
 * header into the right column under the row.
 *
 * Each button sits in a `ToolbarItem`: a shadcn tooltip that names the button
 * and, when the button has a native `title`, shows that text instead (the
 * attribute is lifted off, so the browser's own tooltip doesn't show twice).
 * Each button's icon plays the sidebar's random animation on hover, focus and
 * click (`lib/toolbar-icon-animation.ts`).
 * The icon + label look comes from `.docs-header-toolbar` in
 * `styles/docs-header-toolbar.css` (imported by `docs.css` and by Shared
 * Cites), so the buttons keep their own markup.
 */
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import {
  FullSearchTrigger,
  SearchTrigger,
  type FullSearchTriggerProps,
  type SearchTriggerProps,
} from 'fumadocs-ui/layouts/shared/slots/search-trigger';
import { useSearchContext } from 'fumadocs-ui/contexts/search';
import { buttonVariants } from '../../ui/button';
import { cn } from '../../../lib/utils';
import { toolbarIconAnimationRef } from '../../../lib/toolbar-icon-animation';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip';
import { ThemesMenu } from './themes-menu';
import { DocsToolsSidebarHost } from './docs-tools-sidebar';

/** The element in the docs header the page toolbar is portaled into. */
export const HEADER_TOOLBAR_ID = 'docs-header-toolbar';
/** The toolbar moves into the header from this width up (Tailwind `lg`). */
export const HEADER_TOOLBAR_QUERY = '(min-width: 1024px)';

/**
 * The layout's `searchTrigger.full` slot: a Search button styled like the
 * toolbar's buttons (icon over a label, named again with its hotkey in a
 * tooltip), then the toolbar's spot. Appearance is a page-toolbar item after
 * Info (`ThemesToolbarButton` in `HeaderToolbar`), so it portals with the
 * other tools instead of sitting as a separate layout-slot control. Open tool
 * panels (Marks, Ask AI, …) fill `#docs-tools-sidebar` under that button row
 * once the header moves into the right column. On xl with a TOC, `docs.css`
 * flattens the toolbar root (via `display: contents` on the portal host) into
 * one horizontal topbar row. Like fumadocs' own search box it shows from `md`
 * up; below that the header keeps its icons (`SearchWithThemesIcon`).
 */
export function SearchWithToolbarSlot({ hideIfDisabled }: ComponentProps<typeof FullSearchTrigger>) {
  const { enabled, hotKey, setOpenSearch } = useSearchContext();
  const shortcut = hotKey.map((key) => (typeof key.display === 'string' ? key.display : '')).join('');
  const showSearch = !(hideIfDisabled && !enabled);
  return (
    <div className="docs-page-tools-stack my-auto flex min-w-0 flex-1 flex-col max-md:hidden">
      <div
        ref={toolbarIconAnimationRef}
        role="toolbar"
        aria-label="Page tools"
        className="docs-header-toolbar flex min-w-0 flex-row flex-nowrap items-center gap-1.5 overflow-x-auto"
      >
        {showSearch && (
          <ToolbarItem label="Search" tip={shortcut ? `Search the docs (${shortcut})` : 'Search the docs'}>
            <button
              type="button"
              data-search-full=""
              className={buttonVariants({ size: 'sm', className: 'gap-2 [&_svg]:size-3.5 [&_svg]:text-fd-muted-foreground' })}
              onClick={() => setOpenSearch(true)}
            >
              <Search aria-hidden />
              <span>Search</span>
            </button>
          </ToolbarItem>
        )}
        {/* `display: contents` in docs.css flattens this host into the row above. */}
        <div id={HEADER_TOOLBAR_ID} className="flex min-w-0 flex-row flex-nowrap items-center gap-1.5 max-lg:hidden" />
      </div>
      {/* lg+: page tools portal here; below lg the inline HeaderToolbar owns the host. */}
      <DocsToolsSidebarHost className="max-lg:hidden" />
    </div>
  );
}

/**
 * Appearance as one more page-toolbar button (after Info). From `md` up the
 * narrow header still uses `SearchWithThemesIcon` when the page toolbar is
 * not mounted (welcome / developer docs via `SearchWithThemesSlot`).
 */
export function ThemesToolbarButton() {
  const [open, setOpen] = useState(false);
  return (
    <ToolbarItem label="Appearance" tip="Zoom, fonts, light/dark and color themes" suppressTip={open}>
      <ThemesMenu variant="toolbar" onOpenChange={setOpen} />
    </ToolbarItem>
  );
}

/**
 * The layout's `searchTrigger.full` slot where there is no page toolbar (the
 * welcome page, the developer docs): fumadocs' own search box followed by the
 * Appearance button. Wrapped in one nowrap row so browser zoom cannot stack
 * Search above Appearance as fragment siblings of `[data-header-body]`.
 */
export function SearchWithThemesSlot(props: FullSearchTriggerProps) {
  return (
    <div className="docs-header-sm-tools my-auto min-w-0 flex-1 max-md:hidden">
      <FullSearchTrigger {...props} />
      <div className="docs-header-toolbar flex shrink-0 flex-row flex-nowrap items-center">
        <ThemesToolbarButton />
      </div>
    </div>
  );
}

/**
 * The layout's `searchTrigger.sm` slot, the narrow header's icons: the Appearance
 * menu beside the search icon, in the same group as the sidebar button. One
 * nowrap flex row — a fragment would let a column parent stack the icons.
 */
export function SearchWithThemesIcon(props: SearchTriggerProps) {
  return (
    <div className="docs-header-sm-tools">
      <ThemesMenu variant="icon" />
      <SearchTrigger {...props} />
    </div>
  );
}

/** Where the toolbar renders: the header slot, the page body, or nowhere yet (before hydration). */
function useToolbarHost(): HTMLElement | 'inline' | null {
  const [host, setHost] = useState<HTMLElement | 'inline' | null>(null);
  useEffect(() => {
    const media = window.matchMedia(HEADER_TOOLBAR_QUERY);
    const update = () => {
      const slot = document.getElementById(HEADER_TOOLBAR_ID);
      setHost(media.matches && slot ? slot : 'inline');
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return host;
}

/** The page's toolbar: portaled into the header after search, or inline on small screens. */
export function HeaderToolbar({ children }: { children: ReactNode }) {
  const host = useToolbarHost();
  if (host === null) {
    // Hold the inline toolbar's height on small screens so the body doesn't jump.
    return <div aria-hidden className="h-14 border-b lg:hidden" />;
  }
  if (host === 'inline') {
    return (
      <div className="docs-page-tools-stack border-b py-1">
        <div
          ref={toolbarIconAnimationRef}
          role="toolbar"
          aria-label="Page tools"
          className="docs-header-toolbar flex min-w-0 flex-row flex-nowrap items-center gap-1.5 overflow-x-auto"
        >
          {children}
        </div>
        {/* Inline whenever the header slot is missing — including Shared Cites
            on desktop — so the host cannot be `lg:hidden` or Marks / Ask AI /
            Voice / Info panels portal into a display:none node. Docs pages
            only render this inline toolbar below `lg`. */}
        <DocsToolsSidebarHost />
      </div>
    );
  }
  // No role here: the layout slot already exposes one toolbar; `docs.css` may
  // also flatten this node with `display: contents` into the single topbar row.
  // The tools sidebar host lives on SearchWithToolbarSlot under the button row.
  return createPortal(
    <div
      ref={toolbarIconAnimationRef}
      className="docs-header-toolbar flex min-w-0 flex-row flex-nowrap items-center gap-1.5"
    >
      {children}
    </div>,
    host,
  );
}

/**
 * One toolbar button with a shadcn tooltip. `label` names it; a `title` on
 * the first button inside (often state-dependent, e.g. "Stop reading aloud")
 * replaces `tip` while it is set.
 */
export function ToolbarItem({
  label,
  tip,
  className,
  suppressTip,
  children,
}: {
  label: string;
  tip?: string;
  className?: string;
  /** Hide the tooltip, e.g. while the button's own menu is open over it. */
  suppressTip?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [lifted, setLifted] = useState<string | null>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const lift = () => {
      const button = root.querySelector('button');
      const title = button?.getAttribute('title');
      if (button && title) {
        setLifted(title);
        button.removeAttribute('title');
      }
    };
    lift();
    const observer = new MutationObserver(lift);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
    return () => observer.disconnect();
  }, []);

  const detail = lifted ?? tip;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span ref={ref} data-toolbar-item={label} className={cn('inline-flex min-w-0 shrink', className)}>
          {children}
        </span>
      </TooltipTrigger>
      {!suppressTip && (
        <TooltipContent side="bottom" className="max-w-64">
          <span className="block font-semibold">{label}</span>
          {detail && detail !== label && <span className="block whitespace-pre-line text-slate-300">{detail}</span>}
        </TooltipContent>
      )}
    </Tooltip>
  );
}
