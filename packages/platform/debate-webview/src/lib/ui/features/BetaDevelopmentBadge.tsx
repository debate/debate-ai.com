/**
 * @fileoverview Homepage copy under the store download buttons:
 * "beta — under development".
 *
 * Shown only on {@link BETA_DEVELOPMENT_HOST} (`d.ebate.app`). Hidden on
 * `debate-ai.com`, previews, and SSR so production branding stays clean and
 * hydration matches the server markup.
 *
 * @module features/BetaDevelopmentBadge
 */

"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Sparkles } from "lucide-react";

import { Pill, Reveal } from "./effects";
import { BETA_DEVELOPMENT_HOST, isBetaDevelopmentHost } from "./beta-host";

const subscribeNever = () => () => {};

/**
 * Live browser hostname, or `""` during SSR / before hydration.
 *
 * `useSyncExternalStore` keeps the first client paint aligned with the
 * server (`""` → badge hidden), then re-renders with the real host.
 */
function useBrowserHostname(): string {
  return useSyncExternalStore(
    subscribeNever,
    () => (typeof window !== "undefined" ? window.location.hostname : ""),
    () => "",
  );
}

export interface BetaDevelopmentBadgeProps {
  /**
   * Override the live hostname (tests). When omitted, reads
   * `window.location.hostname` after hydration.
   */
  hostname?: string;
}

/**
 * Accent pill under the homepage store download buttons on the short-domain host.
 *
 * @param props - See {@link BetaDevelopmentBadgeProps}.
 * @returns The pill, or `null` when the host is not {@link BETA_DEVELOPMENT_HOST}.
 */
export function BetaDevelopmentBadge({ hostname }: BetaDevelopmentBadgeProps): ReactNode {
  const liveHost = useBrowserHostname();
  const host = hostname ?? liveHost;
  if (!isBetaDevelopmentHost(host)) return null;

  return (
    <Reveal>
      <span data-testid="beta-development-badge" title={`Visible on ${BETA_DEVELOPMENT_HOST}`}>
        <Pill className="mt-4">
          <Sparkles className="size-3.5" aria-hidden />
          beta — under development
        </Pill>
      </span>
    </Reveal>
  );
}
