/**
 * @fileoverview Optional D1-backed access to Synergy Slayer MDX rows. The web
 * app registers a loader (`apps/debate-web/lib/synergy-slayer-mdx/bind.ts`) so
 * this package never imports `@/`.
 *
 * @module lib/synergy-slayer/access
 */

export type SynergySlayerMdxPage = {
  slug: string;
  title: string;
  description: string;
  content: string;
};

export type SynergySlayerMdxAccess = {
  get: (slug: string) => Promise<SynergySlayerMdxPage | null>;
  list: () => Promise<SynergySlayerMdxPage[]>;
};

let access: SynergySlayerMdxAccess | null = null;

/** Called once by the web app when journal routes run. */
export function registerSynergySlayerMdxAccess(next: SynergySlayerMdxAccess): void {
  access = next;
}

/** Test-only. */
export function clearSynergySlayerMdxAccess(): void {
  access = null;
}

export function getSynergySlayerMdxAccess(): SynergySlayerMdxAccess | null {
  return access;
}
