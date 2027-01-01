"use client";

/**
 * DebateEditor — the React shell around the Debate Editor ProseMirror
 * engine (`../editor/index.js`), replacing the prior TipTap-based
 * ReasonEditor. Speaks the same `content`/`onChange`/`contentKey`/`title`
 * HTML contract the host app's call sites already use (see
 * `LexicalEditorHandle`/`ReasonEditorProps` in the reason-editor package
 * this drops into) so those call sites don't need their own props
 * reshaped — only the shim they import through needs to point here.
 *
 * Command chrome: one Word-style ribbon (`ribbon-template.ts`) — command
 * menus, tabbed groups, and one row of labeled groups in a single toolbar.
 * `MenuBar` (File / Edit / Insert / …, see `menu-bar-categories.ts`) portals
 * into `#ribbon-command-menus` on the ribbon tab bar when `showToolbar` is
 * set. The ribbon is the icon-driven surface; the menus are the
 * click-to-browse index over every command (including ones with no strip
 * button).
 *
 * Debate Editor's engine is a page-level singleton (see singleton.ts) — it
 * cannot run two live instances at once. `live` (default true) controls
 * whether THIS instance claims the singleton and renders the real editor,
 * or renders `ReadOnlyPreview` instead. Hosts that show two docs side by
 * side (Flow's split mode) render exactly one with `live` and the other
 * with `live={false}`, swapping on click via `onActivate`.
 */

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ReadOnlyPreview } from "./ReadOnlyPreview.js";
import { MenuBar } from "./MenuBar.js";
import { SHARE_REQUEST_EVENT } from "../editor/share-request.js";
import * as singleton from "./singleton.js";
// No stylesheet imports here on purpose: the engine's CSS is loaded by
// `singleton.ensureBooted()` together with the engine itself, so importing
// this module (or anything re-exported from the package root) never puts
// Debate Editor's stylesheet on a page that doesn't actually mount the editor.

export interface LexicalEditorHandle {
  getHTML(): string;
  getJSON(): unknown;
  setHTML(html: string): void;
  focus(): void;
  importDocx(bytes: Uint8Array): Promise<void>;
  exportDocx(): Promise<Uint8Array | null>;
  importCmir(bytes: Uint8Array): Promise<void>;
  exportCmir(): Promise<Uint8Array | null>;
}

export interface ReasonEditorProps {
  content?: string;
  contentKey?: string;
  onChange?: (html: string) => void;
  title?: string;
  onTitleChange?: (title: string) => void;
  onShareClick?: () => void;
  editable?: boolean;
  /** Whether the shell renders the `MenuBar` dropdown strip above the
   *  engine's toolbar (default true). `false` leaves just the toolbar
   *  strip — what hosts that supply their own command menus around the
   *  embed want. */
  showToolbar?: boolean;
  showCardTools?: boolean;
  showAiTools?: boolean;
  className?: string;
  autoFocus?: boolean;
  showOutline?: boolean;
  documentId?: string;
  /** Whether THIS instance should claim the page-singleton Debate Editor
   *  engine and render live, vs. a read-only preview. Default true —
   *  every existing call site renders exactly one editor at a time, so
   *  this only needs setting explicitly by hosts showing two docs at
   *  once (Flow split mode). */
  live?: boolean;
  /** Start with Debate Editor's own outline nav pane hidden — for hosts
   *  that render their own document sidebar beside the embed (the
   *  /reason-editor page's file tree + open tabs), where the engine's
   *  default-visible nav pane would claim a second sidebar's worth of
   *  the column. Goes through the transient `navPaneVisible` setting,
   *  so the pull-tab / View-menu toggle still re-shows it, nothing is
   *  persisted, and the previous value is restored on unmount (unless
   *  the user re-showed the pane themselves in the meantime). */
  defaultNavPaneHidden?: boolean;
  /** Open each document in read mode — set for `.cmir` documents. Applied
   *  when a document is mounted (a new `contentKey`), so turning read mode
   *  off with the ribbon button sticks for that document. */
  defaultReadMode?: boolean;
  /** Read-only preview only: fires when the user clicks/focuses it,
   *  requesting to become the live pane. No-op while `live` is true. */
  onActivate?: () => void;
}

export const DebateEditor = forwardRef<LexicalEditorHandle, ReasonEditorProps>(
  function DebateEditor(
    {
      content = "",
      contentKey,
      onChange,
      title,
      onShareClick,
      live = true,
      onActivate,
      className,
      showToolbar = true,
      defaultNavPaneHidden = false,
      defaultReadMode = false,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement>(null);
    const onShareClickRef = useRef(onShareClick);
    onShareClickRef.current = onShareClick;
    const key = contentKey ?? title ?? "default";
    const [claimed, setClaimed] = useState(false);
    const [menuHost, setMenuHost] = useState<HTMLElement | null>(null);
    const [bootError, setBootError] = useState<string | null>(null);
    // Each document keeps its own handler. The last edit can still be inside
    // the change debounce when `key` changes, and it is flushed by the claim
    // effect's cleanup, which runs after this render: through one shared
    // "latest `onChange`" ref it would be reported to the NEXT document, and
    // the host would save this one's text over that one.
    const reporterRef = useRef({ key, onChange });
    if (reporterRef.current.key === key) reporterRef.current.onChange = onChange;
    else reporterRef.current = { key, onChange };
    const reporter = reporterRef.current;

    useEffect(() => {
      const handleShareRequest = () => onShareClickRef.current?.();
      window.addEventListener(SHARE_REQUEST_EVENT, handleShareRequest);
      return () => window.removeEventListener(SHARE_REQUEST_EVENT, handleShareRequest);
    }, []);

    useEffect(() => {
      if (!live) return;
      let cancelled = false;
      setClaimed(false);
      setBootError(null);
      void singleton
        .claim({ key, onChange: (html) => reporter.onChange?.(html) }, content, { readMode: defaultReadMode })
        .then(
          () => {
            if (cancelled) return;
            if (hostRef.current) singleton.attachTo(hostRef.current);
            setClaimed(true);
            // Every newly opened document opens with its outline beside it,
            // even where the pane was closed for the previous one or by the
            // narrow-chrome boot default. Hosts with their own sidebar opt
            // out with `defaultNavPaneHidden`.
            if (!defaultNavPaneHidden) {
              void import("../editor/settings.js").then(({ settings }) => {
                if (!cancelled && !settings.get("navPaneVisible")) settings.set("navPaneVisible", true);
              });
            }
          },
          // A failed boot used to leave "Loading editor…" up forever with
          // nothing but an unhandled rejection in the console. Say so instead.
          (err: unknown) => {
            if (cancelled) return;
            console.error("[debate-editor] Debate Editor failed to load:", err);
            setBootError(err instanceof Error ? err.message : String(err));
          },
        );
      return () => {
        cancelled = true;
        // `release` flushes whatever edit is still inside the change
        // debounce, under THIS key — otherwise switching documents (or
        // closing the pane) inside that window either drops the last edits
        // or files them under the document that comes next.
        singleton.release(key);
      };
      // Re-claim when the document identity changes; `content` is applied
      // by the same effect on that path (see singleton.claim's isNewKey
      // branch) so it's intentionally not a dep here — a same-key content
      // change is handled by the effect below instead.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [live, key]);

    // Host-supplied-sidebar mode: start the engine's nav pane hidden via
    // the transient `navPaneVisible` setting. Deliberately keyed off
    // [defaultNavPaneHidden, live] only — NOT `key` — so switching
    // documents doesn't re-hide a pane the user pulled back open. The
    // settings store is a plain module singleton, importable before the
    // engine boots; setting it early means boot's applyNavPaneVisible()
    // already sees the hidden state (no flash of the pane).
    useEffect(() => {
      if (!defaultNavPaneHidden || !live) return;
      let alive = true;
      let didHide = false;
      void import("../editor/settings.js").then(({ settings }) => {
        if (!alive || !settings.get("navPaneVisible")) return;
        didHide = true;
        settings.set("navPaneVisible", false);
      });
      return () => {
        alive = false;
        // Restore only what this mount changed, and only if the user
        // hasn't re-shown the pane themselves in the meantime.
        if (!didHide) return;
        void import("../editor/settings.js").then(({ settings }) => {
          if (!settings.get("navPaneVisible")) settings.set("navPaneVisible", true);
        });
      };
    }, [defaultNavPaneHidden, live]);

    // Same-identity external content updates (e.g. a realtime sync
    // overwriting `content` while this key is still the live doc).
    useEffect(() => {
      if (!live || !claimed) return;
      void singleton.claim({ key, onChange: (html) => reporter.onChange?.(html) }, content);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [live, claimed, content]);

    useImperativeHandle(
      ref,
      (): LexicalEditorHandle => ({
        getHTML: () => {
          const bridge = singleton.getBridgeModule();
          const view = singleton.isLiveKey(key) ? singleton.getEngineModule()?.getActiveView() : null;
          return view && bridge ? bridge.docToHtml(view.state.doc) : content;
        },
        getJSON: () =>
          (singleton.isLiveKey(key) ? singleton.getEngineModule()?.getActiveView() : null)?.state.doc.toJSON() ??
          null,
        setHTML: (html: string) => {
          void singleton.claim(
            { key, onChange: (h) => reporter.onChange?.(h) },
            html,
            { report: true },
          );
        },
        focus: () => {
          singleton.getEngineModule()?.getActiveView()?.focus();
        },
        importDocx: async (bytes: Uint8Array) => {
          const engineApi = await import("../index.js");
          const doc = await engineApi.fromDocx(bytes);
          const bridge = await import("./html-bridge.js");
          await singleton.claim(
            { key, onChange: (h) => reporter.onChange?.(h) },
            bridge.docToHtml(doc),
            { report: true },
          );
        },
        exportDocx: async () => {
          const view = singleton.isLiveKey(key) ? singleton.getEngineModule()?.getActiveView() : null;
          if (!view) return null;
          const engineApi = await import("../index.js");
          return engineApi.toDocx(view.state.doc);
        },
        importCmir: async (bytes: Uint8Array) => {
          const engineApi = await import("../index.js");
          const { doc } = engineApi.parseNative(bytes);
          const bridge = await import("./html-bridge.js");
          await singleton.claim(
            { key, onChange: (h) => reporter.onChange?.(h) },
            bridge.docToHtml(doc),
            { report: true, readMode: true },
          );
        },
        exportCmir: async () => {
          const view = singleton.isLiveKey(key) ? singleton.getEngineModule()?.getActiveView() : null;
          if (!view) return null;
          const engineApi = await import("../index.js");
          return engineApi.serializeNative(view.state.doc);
        },
      }),
      [key, content],
    );

    useEffect(() => {
      if (!claimed || !showToolbar) {
        setMenuHost(null);
        return;
      }
      setMenuHost(hostRef.current?.querySelector<HTMLElement>("#ribbon-command-menus") ?? null);
    }, [claimed, showToolbar, key]);

    if (!live) {
      return (
        <ReadOnlyPreview content={content} title={title} className={className} onActivate={onActivate} />
      );
    }

    const menuBar = showToolbar ? <MenuBar /> : null;

    return (
      <div className={"dec-cardmirror-embed flex h-full w-full flex-col overflow-hidden" + (className ? ` ${className}` : "")}>
        {menuBar && !menuHost ? menuBar : null}
        {menuBar && menuHost ? createPortal(menuBar, menuHost) : null}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div ref={hostRef} className="dec-cardmirror-viewport h-full w-full" />
          {!claimed && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
              {bootError ? `Couldn't load the editor: ${bootError}. Reload the page to try again.` : "Loading editor…"}
            </div>
          )}
        </div>
      </div>
    );
  },
);
