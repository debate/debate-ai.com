/**
 * @fileoverview Neutral loading placeholder matching the shadcn Skeleton
 * primitive. Pulses only when motion is allowed.
 */

import type { ComponentProps } from "react";

import { cn } from "../lib/utils";

/**
 * A tinted block for loading states. Collapses to a static fill under
 * prefers-reduced-motion.
 */
function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("rounded-md bg-accent motion-safe:animate-pulse", className)}
      {...props}
    />
  );
}

export { Skeleton };
