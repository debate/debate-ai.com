/**
 * @file page-neighbours.ts
 * @description The previous and next page of a docs page, as the page footer
 * links them.
 *
 * Fumadocs' footer (`PageFooter`, `fumadocs-ui/layouts/docs/page`) is a client
 * component that reads the tree through a hook, so the Navigation menu
 * (`components/fumadocs/layout/page-navigation-menu.tsx`) cannot reuse it
 * directly. This is the same walk over the same page tree: folders in order,
 * each folder's index page first, external links skipped, and the neighbours
 * are the entries either side of the current page.
 */
import type { Node, Root } from 'fumadocs-core/page-tree';
import type { ReactNode } from 'react';

/** A linked neighbour: the page's full title and where it lives. */
export interface PageNeighbour {
  name: ReactNode;
  url: string;
}

export interface PageNeighbours {
  previous?: PageNeighbour;
  next?: PageNeighbour;
}

/** Every page in reading order, as the footer lists them. */
function footerPages(tree: Root): PageNeighbour[] {
  const list: PageNeighbour[] = [];
  const visit = (node: Node) => {
    if (node.type === 'folder') {
      if (node.index) visit(node.index);
      node.children.forEach(visit);
    } else if (node.type === 'page' && !node.external) {
      list.push({ name: node.name, url: node.url });
    }
  };
  tree.children.forEach(visit);
  return list;
}

function normalize(url: string): string {
  return url.length > 1 && url.endsWith('/') ? url.slice(0, -1) : url;
}

/** The pages either side of the page at `url`; empty when it is not in the tree. */
export function getPageNeighbours(tree: Root, url: string): PageNeighbours {
  const list = footerPages(tree);
  const here = normalize(url);
  const index = list.findIndex((page) => normalize(page.url) === here);
  if (index === -1) return {};
  return { previous: list[index - 1], next: list[index + 1] };
}
