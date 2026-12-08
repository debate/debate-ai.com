"use client"
/**
 * @fileoverview Ensures Shared Cites Actions use the MDX docs page-tool menus.
 * Importing the bind module registers them before child routes render.
 */
import "@/lib/shared-cites-page-tools/bind"

/** Invisible binder mounted from the root layout. */
export function SharedCitesPageToolsBind() {
  return null
}
