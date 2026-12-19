/**
 * @fileoverview The "Learning" section at the end of the sidebar tree:
 * News first, then Lectures, Homepage, then every
 * other help docs page, as an ordinary section that scrolls with the rest of
 * the column.
 * It starts expanded to the second level: the section is open and so are its
 * top-level folders (Blog, Help Guide, Learn), while folders nested deeper start
 * collapsed. Any of them can still be collapsed by hand.
 *
 * The page tree belongs to the help docs (`@debate-ai/help-docs`), which this
 * package does not import: the app serves it as JSON at
 * {@link DOCS_TREE_URL}, and the section fetches it as soon as the sidebar
 * mounts. If that request fails, collapsing and reopening the section tries
 * again. Rows are full page
 * loads, since `/docs` renders outside the app's own layout.
 *
 * On `/docs` the docs layout portals its own, richer tree into the same spot
 * (`app-sidebar-docs-tree.tsx`), so this renders nothing there.
 *
 * @module components/sidebar-nav/DocsNavTree
 */

"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BookOpen } from "lucide-react";
import { TreeItem } from "./TreeItem";
import {
  ALL_LEARNING_LINKS,
  LEARNING_LINKS,
  LEARNING_SECTION_TITLE,
  matchesLearningLink,
} from "./sidebar-tool-sections";

/** Where the app serves the docs' page tree (`app/docs/api/docs-tree`). */
export const DOCS_TREE_URL = "/docs/api/docs-tree";
/** The docs' landing page, for the section heading's ctrl/middle-click. */
export const DOCS_HOME_URL = "/docs";

/** Folders at this depth or shallower start expanded (0 = none: only the top-level labels show). */
export const DOCS_NAV_OPEN_DEPTH = 0;

/** One row of the docs' page tree, as the app serves it. */
export type DocsTreeNode =
  | { type: "page"; name: string; url: string; external?: boolean }
  | { type: "separator"; name: string }
  | { type: "folder"; name: string; url?: string; children: DocsTreeNode[] };

/** The Journal of Argument Intelligence's address: part of the docs site, outside `/docs`. */
export const JOURNAL_HOME_URL = "/journal";

/** The product blog, same Fumadocs chrome as `/docs`, outside `/docs`. */
export const BLOG_HOME_URL = "/blog";

/** Whether `pathname` is `/docs`, `/journal`, or `/blog`, or a page under one of them. */
export function isDocsRoute(pathname: string | null | undefined): boolean {
  return [DOCS_HOME_URL, JOURNAL_HOME_URL, BLOG_HOME_URL].some(
    (home) => pathname === home || (pathname?.startsWith(`${home}/`) ?? false),
  );
}

let treeRequest: Promise<DocsTreeNode[]> | null = null;

/** Fetches the docs tree once per page load; a failed request may be retried. */
function loadDocsTree(): Promise<DocsTreeNode[]> {
  treeRequest ??= fetch(DOCS_TREE_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`docs tree: HTTP ${response.status}`);
      return response.json() as Promise<DocsTreeNode[]>;
    })
    .catch((error: unknown) => {
      treeRequest = null;
      throw error;
    });
  return treeRequest;
}

export function DocsNavTree({
  defaultExpanded = true,
  strategyLecturesActive,
  lectureCount,
}: {
  defaultExpanded?: boolean;
  /**
   * When set by the videos sidebar, overrides pathname matching for Lectures
   * so Formats-section categories under `/lectures` do not light it (those
   * belong to Debate Rounds).
   */
  strategyLecturesActive?: boolean;
  /** Optional lecture-library total shown beside Lectures. */
  lectureCount?: number;
} = {}) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [tree, setTree] = useState<DocsTreeNode[] | null>(null);
  const [failed, setFailed] = useState(false);
  const onDocs = isDocsRoute(pathname);

  // Following a pinned link, or a page in the Argument Overviews folder, re-opens Learning if it was collapsed.
  useEffect(() => {
    if (
      strategyLecturesActive ||
      ALL_LEARNING_LINKS.some((link) => matchesLearningLink(pathname, link))
    ) {
      setExpanded(true);
    }
  }, [pathname, strategyLecturesActive]);

  // Load once the section is open; a failed request is retried when reopened.
  useEffect(() => {
    if (!expanded || onDocs || tree) return;
    let cancelled = false;
    setFailed(false);
    loadDocsTree().then(
      (nodes) => !cancelled && setTree(nodes),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [onDocs, expanded, tree]);

  if (onDocs) return null;

  return (
    <TreeItem
      level={1}
      title={LEARNING_SECTION_TITLE}
      icon={BookOpen}
      sectionHref={DOCS_HOME_URL}
      expanded={expanded}
      onToggleExpand={() => setExpanded((value) => !value)}
    >
      {LEARNING_LINKS.map((link) => {
        const isLectures = link.href === "/lectures";
        const isActive = isLectures
          ? (strategyLecturesActive ?? matchesLearningLink(pathname, link))
          : matchesLearningLink(pathname, link);
        return (
          <TreeItem
            key={link.href}
            level={2}
            plain
            href={link.href}
            title={link.title}
            icon={link.icon}
            count={isLectures ? lectureCount : undefined}
            isActive={isActive}
            reloadDocument={link.reloadDocument || isDocsRoute(link.href)}
          />
        );
      })}
      {tree ? (
        tree
          // The landing page (`/docs`, titled Introduction) is not a sidebar row.
          .filter((node) => !(node.type === "page" && node.url === DOCS_HOME_URL))
          .map((node, i) => <DocsTreeRow key={`${node.type}:${node.name}:${i}`} node={node} depth={1} />)
      ) : (
        <p className="px-1.5 py-1 text-xs text-muted-foreground">
          {failed ? "Couldn't load the docs." : "Loading…"}
        </p>
      )}
    </TreeItem>
  );
}

function DocsTreeRow({ node, depth }: { node: DocsTreeNode; depth: number }) {
  if (node.type === "separator") {
    return node.name ? (
      <p className="px-1.5 pb-0.5 pt-1.5 text-[11px] font-medium tracking-wide text-muted-foreground [font-variant:small-caps]">
        {node.name}
      </p>
    ) : null;
  }
  if (node.type === "folder") return <DocsFolderRow folder={node} depth={depth} />;
  return <TreeItem level={3} href={node.url} title={node.name} reloadDocument />;
}

function DocsFolderRow({
  folder,
  depth,
}: {
  folder: Extract<DocsTreeNode, { type: "folder" }>;
  depth: number;
}) {
  const [expanded, setExpanded] = useState(depth <= DOCS_NAV_OPEN_DEPTH);
  return (
    <TreeItem
      level={2}
      href={folder.url}
      title={folder.name}
      reloadDocument
      expanded={expanded}
      onToggleExpand={() => setExpanded((value) => !value)}
    >
      {folder.children.map((node, i) => (
        <DocsTreeRow key={`${node.type}:${node.name}:${i}`} node={node} depth={depth + 1} />
      ))}
    </TreeItem>
  );
}
