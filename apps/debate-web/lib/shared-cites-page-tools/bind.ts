/**
 * @fileoverview Registers the MDX docs page-tool menus for Shared Cites.
 * Side-effect import from the client layout so {@link CardActionsSidebar}
 * reuses the exact help-docs menus (not a parallel copy).
 *
 * @module lib/shared-cites-page-tools/bind
 */
"use client"

import { registerSharedCitesPageTools } from "@debate-ai/research-evidence"
import { sharedCitesPageTools } from "@debate-ai/help-docs/shared-cites-page-tools"

registerSharedCitesPageTools(sharedCitesPageTools)
