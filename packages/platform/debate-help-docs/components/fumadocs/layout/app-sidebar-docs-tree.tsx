'use client';

/**
 * @file app-sidebar-docs-tree.tsx
 * @description The docs' page tree as a section of the app's sidebar.
 *
 * The app has one sidebar on every view, /docs included (the web app's
 * `DocsAppChrome` puts it beside this layout). Fumadocs' own sidebar used to
 * sit next to it, so /docs showed two navigation columns. On desktop that
 * one is now hidden (`styles/docs.css`) and this renders the same page tree
 * into an empty slot the app's sidebar leaves for it, through a portal, so the
 * docs' navigation scrolls, resizes and hides with the rest of the column.
 * Below `md` the app's column is not drawn and Fumadocs' drawer stays the
 * docs' navigation.
 *
 * The tree starts collapsed to the first level: top-level folders (Blog,
 * Argument Overviews, etc.) are shown but not expanded. Only the folders on the current
 * page's path open, so the active page stays reachable; `defaultOpen` in a
 * folder's meta.json is ignored here.
 * Every folder can be expanded or collapsed by hand. The current page is
 * scrolled into view in the sidebar when the docs open and after each
 * navigation. Lectures then Homepage are pinned first, matching
 * `DocsNavTree`. The tree's own `/docs` page is left out, so the landing page
 * is not a row here. Off `/docs` those pages are the Learning section of
 * the tree (`DocsNavTree` in @debate-ai/videos, fed by `routes/tree-route.ts`),
 * opened to the same depth.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, ChevronRight } from 'lucide-react';
import type { Folder, Node, Root } from 'fumadocs-core/page-tree';
import {
  LEARNING_LINKS,
  LEARNING_SECTION_TITLE,
  matchesLearningLink,
} from '@debate-ai/videos/src/components/navigation/sidebar-nav/sidebar-tool-sections';

/** Folders at this depth or shallower start expanded (0 = none by depth). */
export const DOCS_TREE_OPEN_DEPTH = 0;

/** Mirrors `DOCS_SIDEBAR_SLOT_ID` in debate-webview's `app-sidebar.tsx`. */
export const APP_SIDEBAR_DOCS_SLOT_ID = 'app-sidebar-docs-slot';

const ROW =
  'flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[13px] leading-5 transition-colors hover:bg-accent hover:text-foreground';

export function AppSidebarDocsTree({ tree }: { tree: Root }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(true);

  // The slot is in the app's sidebar (`DocsAppChrome` / `AppSidebar`), outside
  // this layout's own tree. Streaming can mount the docs layout before the
  // sidebar slot exists, so keep watching until it appears rather than looking
  // up once and leaving Learning empty for the whole visit.
  useEffect(() => {
    const find = () => document.getElementById(APP_SIDEBAR_DOCS_SLOT_ID);
    const found = find();
    if (found) {
      setSlot(found);
      return;
    }
    const observer = new MutationObserver(() => {
      const next = find();
      if (!next) return;
      setSlot(next);
      observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // Keep the current page in view: on first open and after each navigation.
  // Runs a frame later so folders opened for the new page have rendered.
  const pathname = usePathname();
  useEffect(() => {
    if (!slot) return;
    const frame = requestAnimationFrame(() => {
      const active = slot.querySelector<HTMLElement>('[aria-current="page"]');
      if (active) scrollIntoSidebarView(active);
    });
    return () => cancelAnimationFrame(frame);
  }, [slot, pathname]);

  if (!slot) return null;

  return createPortal(
    <nav aria-label="Docs" className="flex flex-col gap-px text-sm">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={`${ROW} py-0.5 text-[11px] font-medium tracking-wide text-muted-foreground [font-variant:small-caps]`}
      >
        <BookOpen className="size-4 shrink-0 text-muted-foreground" />
        <span className="flex-1 truncate">{LEARNING_SECTION_TITLE}</span>
        <ChevronRight className={`size-3 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <ul className="ms-2 flex flex-col gap-px border-s border-border/60 ps-2">
          {LEARNING_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <li key={link.href}>
                <PageLink
                  url={link.href}
                  name={link.title}
                  icon={<Icon className="size-4" />}
                  active={matchesLearningLink(pathname, link)}
                />
              </li>
            );
          })}
          {tree.children
            // The landing page (`/docs`, titled Introduction) is not a sidebar row.
            .filter((node) => !(node.type === 'page' && node.url === '/docs'))
            .map((node, i) => (
              <TreeNode key={node.$id ?? i} node={node} depth={1} />
            ))}
        </ul>
      )}
    </nav>,
    slot,
  );
}

function TreeNode({ node, depth }: { node: Node; depth: number }) {
  const pathname = usePathname();

  if (node.type === 'separator') {
    return node.name ? (
      <li className="mt-3 px-1.5 pb-0.5 text-[11px] font-medium tracking-wide text-muted-foreground [font-variant:small-caps]">
        {node.name}
      </li>
    ) : null;
  }

  if (node.type === 'folder') return <FolderNode folder={node} pathname={pathname} depth={depth} />;

  return (
    <li>
      <PageLink url={node.url} name={node.name} icon={node.icon} external={node.external} active={pathname === node.url} />
    </li>
  );
}

function FolderNode({ folder, pathname, depth }: { folder: Folder; pathname: string | null; depth: number }) {
  const containsActive = pathname != null && folderContains(folder, pathname);
  // Start collapsed by depth; open only for the current page's path.
  const [open, setOpen] = useState(depth <= DOCS_TREE_OPEN_DEPTH || containsActive);

  // Opening a page inside a closed folder opens it; nothing closes for you.
  useEffect(() => {
    if (containsActive) setOpen(true);
  }, [containsActive]);

  return (
    <li>
      <div className="flex items-center">
        {folder.index ? (
          <PageLink
            url={folder.index.url}
            name={folder.name}
            icon={folder.icon}
            external={folder.index.external}
            active={pathname === folder.index.url}
          />
        ) : (
          <button type="button" className={ROW} onClick={() => setOpen((value) => !value)}>
            {folder.icon ? <span className="shrink-0 text-muted-foreground [&_svg]:size-4">{folder.icon}</span> : null}
            <span className="flex-1 truncate">{folder.name}</span>
          </button>
        )}
        <button
          type="button"
          aria-label={open ? 'Collapse' : 'Expand'}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ChevronRight className={`size-3 transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
      </div>
      {open && (
        <ul className="ms-2 flex flex-col gap-px border-s border-border/60 ps-2">
          {folder.children.map((node, i) => (
            <TreeNode key={node.$id ?? i} node={node} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

function PageLink({
  url,
  name,
  icon,
  external,
  active,
}: {
  url: string;
  name: ReactNode;
  icon?: ReactNode;
  external?: boolean;
  active: boolean;
}) {
  const className = `${ROW} ${active ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground'}`;
  const content = (
    <>
      {icon ? <span className="shrink-0 [&_svg]:size-4">{icon}</span> : null}
      <span className="flex-1 truncate">{name}</span>
    </>
  );
  if (external) {
    return (
      <a href={url} className={className} target="_blank" rel="noreferrer">
        {content}
      </a>
    );
  }
  return (
    <Link href={url} className={className} aria-current={active ? 'page' : undefined}>
      {content}
    </Link>
  );
}

function folderContains(folder: Folder, pathname: string): boolean {
  if (folder.index?.url === pathname) return true;
  return folder.children.some((node) =>
    node.type === 'page' ? node.url === pathname : node.type === 'folder' && folderContains(node, pathname),
  );
}

/**
 * Centres `el` in its nearest scrollable ancestor (the sidebar column) without
 * scrolling the page itself, which `Element.scrollIntoView` would also do.
 */
function scrollIntoSidebarView(el: HTMLElement) {
  let parent = el.parentElement;
  while (parent) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) break;
    parent = parent.parentElement;
  }
  if (!parent) return;
  const elRect = el.getBoundingClientRect();
  const parentRect = parent.getBoundingClientRect();
  const offset = elRect.top - parentRect.top - (parent.clientHeight - elRect.height) / 2;
  parent.scrollTo({ top: parent.scrollTop + offset, behavior: 'smooth' });
}
